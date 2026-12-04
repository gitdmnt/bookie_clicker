//! D1 に対するリポジトリ。SQL は `Stmt` にまとめ、`SqlExec` 経由で実行する。
//! 複数文は `SqlExec::batch` (D1 batch = 1 トランザクション) でまとめて実行する。

use bookie_core::domain::{Book, Lap, ReadingLog};
use bookie_core::ports::{DbError, Filter, FilterValue, QueryBuilder};
use chrono::Utc;
use serde_json::Value;

use super::exec::{SqlExec, Stmt};
use crate::models::TimerSession;
use crate::p;

pub struct Repo<E: SqlExec> {
    pub(super) exec: E,
}

// ================================================================
// Statement builders (純粋関数。テストで SQLite 上でも実行する)
// ================================================================

pub(super) const OWNED_LOG_ROW: &str = "SELECT 1 FROM reading_logs rl JOIN user_books ub ON rl.user_book_id = ub.id WHERE rl.id = ? AND ub.user_id = ?";

/// 既存行は空の項目だけ新しい値で埋める。ユーザーが直した値は上書きしない。
const UPSERT_MASTER_SQL: &str = "INSERT INTO books_master (isbn, title, series_title, authors, publisher, year, page_count, image_url, ndc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) \
ON CONFLICT(isbn) DO UPDATE SET \
title = COALESCE(NULLIF(books_master.title, ''), excluded.title), \
series_title = COALESCE(NULLIF(books_master.series_title, ''), excluded.series_title), \
authors = CASE WHEN books_master.authors IN ('', '[]') THEN excluded.authors ELSE books_master.authors END, \
publisher = COALESCE(NULLIF(books_master.publisher, ''), excluded.publisher), \
year = CASE WHEN COALESCE(books_master.year, 0) = 0 THEN excluded.year ELSE books_master.year END, \
page_count = CASE WHEN COALESCE(books_master.page_count, 0) = 0 THEN excluded.page_count ELSE books_master.page_count END, \
image_url = COALESCE(NULLIF(books_master.image_url, ''), excluded.image_url), \
ndc = COALESCE(books_master.ndc, excluded.ndc)";

fn upsert_master_stmt(book: &Book) -> Result<Stmt, DbError> {
    let authors_json = serde_json::to_string(&book.authors)
        .map_err(|e| DbError::Query(format!("Failed to serialize authors: {}", e)))?;
    Ok(Stmt::new(
        UPSERT_MASTER_SQL,
        p![
            book.isbn,
            &book.title,
            book.series_title.as_deref().unwrap_or(""),
            authors_json,
            &book.publisher,
            book.year,
            book.page_count,
            &book.image_url,
            book.ndc.as_deref(),
        ],
    ))
}

fn insert_user_book_stmt(user_id: &str, isbn: u64) -> Stmt {
    Stmt::new(
        "INSERT INTO user_books (id, user_id, isbn, added_at) VALUES (?, ?, ?, ?)",
        p![
            ulid::Ulid::new().to_string(),
            user_id,
            isbn,
            Utc::now().to_rfc3339(),
        ],
    )
}

/// user_books から user_book_id を引いて読書ログを挿入する。他人の本 / 未所持なら 0 行。
pub(super) fn insert_reading_log_stmt(log: &ReadingLog, id: &str, user_id: &str) -> Stmt {
    Stmt::new(
        "INSERT INTO reading_logs (id, user_book_id, created_at, session_duration_sec, page_start, page_end, rating) \
         SELECT ?, ub.id, ?, ?, ?, ?, ? FROM user_books ub WHERE ub.user_id = ? AND ub.isbn = ?",
        p![
            id,
            &log.created_at,
            log.session_duration_sec,
            log.page[0],
            log.page[1],
            log.rating,
            user_id,
            log.isbn,
        ],
    )
}

/// ログの持ち主が user_id のときだけラップを挿入する。
pub(super) fn insert_lap_stmt(lap: &Lap, log_id: &str, user_id: &str) -> Stmt {
    Stmt::new(
        format!(
            "INSERT INTO laps (id, reading_log_id, elapsed_ms, note, ref_page, created_at) \
             SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS ({})",
            OWNED_LOG_ROW
        ),
        p![
            lap.id
                .clone()
                .unwrap_or_else(|| ulid::Ulid::new().to_string()),
            log_id,
            lap.elapsed_ms,
            lap.note.as_deref().unwrap_or(""),
            lap.ref_page,
            &lap.created_at,
            log_id,
            user_id,
        ],
    )
}

fn find_laps_stmt(user_id: &str, log_id: &str) -> Stmt {
    Stmt::new(
        "SELECT l.* FROM laps l \
         JOIN reading_logs rl ON l.reading_log_id = rl.id \
         JOIN user_books ub ON rl.user_book_id = ub.id \
         WHERE l.reading_log_id = ? AND ub.user_id = ?",
        p![log_id, user_id],
    )
}

fn delete_lap_stmt(user_id: &str, lap_id: &str) -> Stmt {
    Stmt::new(
        "DELETE FROM laps WHERE id = ? AND reading_log_id IN \
         (SELECT rl.id FROM reading_logs rl JOIN user_books ub ON rl.user_book_id = ub.id WHERE ub.user_id = ?)",
        p![lap_id, user_id],
    )
}

fn limit_offset(query: &QueryBuilder) -> String {
    let mut clause = String::new();
    if let Some(limit) = query.limit {
        clause.push_str(&format!(" LIMIT {}", limit));
    }
    if let Some(offset) = query.offset {
        clause.push_str(&format!(" OFFSET {}", offset));
    }
    clause
}

fn eq_string(query: &QueryBuilder, field: &str) -> Option<String> {
    query.filters.iter().find_map(|f| match f {
        Filter::Eq(name, FilterValue::String(s)) if name == field => Some(s.clone()),
        _ => None,
    })
}

fn eq_u64(query: &QueryBuilder, field: &str) -> Option<u64> {
    query.filters.iter().find_map(|f| match f {
        Filter::Eq(name, FilterValue::U64(n)) if name == field => Some(*n),
        _ => None,
    })
}

fn require_user(query: &QueryBuilder) -> Result<String, DbError> {
    eq_string(query, "user_id")
        .filter(|s| !s.is_empty())
        .ok_or_else(|| DbError::Query("user_id filter is required".to_string()))
}

fn find_books_stmt(query: &QueryBuilder) -> Result<Stmt, DbError> {
    let user_id = require_user(query)?;
    let mut sql =
        "SELECT bm.*, ub.added_at AS created_at FROM books_master bm INNER JOIN user_books ub ON ub.isbn = bm.isbn WHERE ub.user_id = ?"
            .to_string();
    let mut params = p![user_id];
    if let Some(isbn) = eq_u64(query, "isbn") {
        sql.push_str(" AND bm.isbn = ?");
        params.extend(p![isbn]);
    }
    sql.push_str(&limit_offset(query));
    Ok(Stmt::new(sql, params))
}

/// ISBN 必須。ユーザー自身の所持記録 (user_books) だけを消す。
fn delete_books_stmt(query: &QueryBuilder) -> Result<Stmt, DbError> {
    let user_id = require_user(query)?;
    let isbn = eq_u64(query, "isbn")
        .ok_or_else(|| DbError::Query("isbn filter is required for delete".to_string()))?;
    Ok(Stmt::new(
        "DELETE FROM user_books WHERE user_id = ? AND isbn = ?",
        p![user_id, isbn],
    ))
}

fn find_reading_logs_stmt(query: &QueryBuilder) -> Result<Stmt, DbError> {
    let user_id = require_user(query)?;
    let mut sql = "SELECT rl.id as id, ub.isbn as isbn, rl.created_at, rl.session_duration_sec, rl.page_start, rl.page_end, rl.rating \
                   FROM reading_logs rl JOIN user_books ub ON rl.user_book_id = ub.id WHERE ub.user_id = ?"
        .to_string();
    let mut params = p![user_id];
    if let Some(isbn) = eq_u64(query, "isbn") {
        sql.push_str(" AND ub.isbn = ?");
        params.extend(p![isbn]);
    }
    if let Some(id) = eq_string(query, "id") {
        sql.push_str(" AND rl.id = ?");
        params.extend(p![id]);
    }
    sql.push_str(&limit_offset(query));
    Ok(Stmt::new(sql, params))
}

/// ID 必須。ユーザー自身のログだけを消す。
fn delete_reading_logs_stmt(query: &QueryBuilder) -> Result<Stmt, DbError> {
    let user_id = require_user(query)?;
    let id = eq_string(query, "id")
        .filter(|s| !s.is_empty())
        .ok_or_else(|| DbError::Query("id filter is required for delete".to_string()))?;
    Ok(Stmt::new(
        "DELETE FROM reading_logs WHERE id = ? AND user_book_id IN (SELECT id FROM user_books WHERE user_id = ?)",
        p![id, user_id],
    ))
}

const TIMER_COLUMNS: &str =
    "id, user_id, start_time, stop_time, is_saved, created_at, updated_at, paused_ms";

// ================================================================
// Row parsers
// ================================================================

pub(super) fn parse_book(row: &Value) -> Option<Book> {
    Some(Book {
        isbn: row.get("isbn")?.as_u64()?,
        title: row.get("title")?.as_str()?.to_string(),
        series_title: row
            .get("series_title")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        authors: serde_json::from_str(row.get("authors")?.as_str()?).ok()?,
        publisher: row.get("publisher")?.as_str()?.to_string(),
        // 手入力で出版年が空の本は NULL。落とさず 0 (不明) にする
        year: row.get("year").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
        page_count: row.get("page_count")?.as_u64()? as u32,
        image_url: row.get("image_url")?.as_str()?.to_string(),
        ndc: row.get("ndc").and_then(|v| v.as_str()).map(String::from),
        created_at: row
            .get("created_at")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    })
}

pub(super) fn parse_reading_log(row: &Value) -> Option<ReadingLog> {
    Some(ReadingLog {
        id: row.get("id")?.as_str().map(|s| s.to_string()),
        isbn: row.get("isbn")?.as_u64()?,
        created_at: row.get("created_at")?.as_str()?.to_string(),
        session_duration_sec: row.get("session_duration_sec")?.as_u64()?,
        page: [
            row.get("page_start")?.as_u64()? as u16,
            row.get("page_end")?.as_u64()? as u16,
        ],
        rating: row.get("rating").and_then(|v| v.as_u64()).map(|r| r as u8),
    })
}

pub(super) fn parse_lap(row: &Value) -> Option<Lap> {
    Some(Lap {
        id: row.get("id")?.as_str().map(|s| s.to_string()),
        elapsed_ms: row.get("elapsed_ms")?.as_u64()?,
        note: row
            .get("note")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string()),
        ref_page: row
            .get("ref_page")
            .and_then(|v| v.as_u64())
            .map(|p| p as u32),
        created_at: row.get("created_at")?.as_str()?.to_string(),
    })
}

fn parse_timer_session(row: &Value) -> Result<TimerSession, DbError> {
    let get_str = |key: &str| -> Result<String, DbError> {
        row.get(key)
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .ok_or_else(|| DbError::Query(format!("Missing field: {}", key)))
    };
    Ok(TimerSession {
        id: get_str("id")?,
        user_id: get_str("user_id")?,
        start_time: get_str("start_time")?,
        stop_time: row
            .get("stop_time")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        is_saved: row.get("is_saved").and_then(|v| v.as_i64()).unwrap_or(0) != 0,
        created_at: get_str("created_at")?,
        updated_at: get_str("updated_at")?,
        paused_ms: row.get("paused_ms").and_then(|v| v.as_i64()).unwrap_or(0),
    })
}

// ================================================================
// Repo
// ================================================================

impl<E: SqlExec> Repo<E> {
    pub fn new(exec: E) -> Self {
        Self { exec }
    }

    // ---------------- books ----------------

    /// books_master に無ければ追加し、user_books に所持記録を作る (1 batch)。
    pub async fn add_book_with_user(&self, book: Book, user_id: &str) -> Result<(), DbError> {
        let stmts = vec![
            upsert_master_stmt(&book)?,
            insert_user_book_stmt(user_id, book.isbn),
        ];
        self.exec
            .batch(stmts)
            .await
            .map(|_| ())
            .map_err(|e| match e {
                DbError::UniqueConstraint(_) => DbError::UniqueConstraint(format!(
                    "User {} already has ISBN {}",
                    user_id, book.isbn
                )),
                other => other,
            })
    }

    /// 書誌情報をまとめて books_master に追加する (1 batch)。既存行は空の項目だけ補う。
    pub async fn upsert_books_master(&self, books: &[Book]) -> Result<(), DbError> {
        if books.is_empty() {
            return Ok(());
        }
        let stmts = books
            .iter()
            .map(upsert_master_stmt)
            .collect::<Result<Vec<_>, _>>()?;
        self.exec.batch(stmts).await.map(|_| ())
    }

    /// `user_id` フィルタ必須。ユーザーが所持する本だけを返す。
    pub async fn find_books(&self, query: QueryBuilder) -> Result<Vec<Book>, DbError> {
        let rows = self.exec.query(find_books_stmt(&query)?).await?;
        Ok(rows.iter().filter_map(parse_book).collect())
    }

    /// `user_id` と `isbn` フィルタ必須。ユーザー自身の所持記録だけを削除する。
    pub async fn delete_books(&self, query: QueryBuilder) -> Result<u64, DbError> {
        let changes = self.exec.batch(vec![delete_books_stmt(&query)?]).await?;
        Ok(changes.first().copied().unwrap_or(0))
    }

    // ---------------- reading logs ----------------

    pub async fn add_reading_log_with_user(
        &self,
        log: ReadingLog,
        user_id: &str,
    ) -> Result<String, DbError> {
        let id = log
            .id
            .clone()
            .unwrap_or_else(|| ulid::Ulid::new().to_string());
        let changes = self
            .exec
            .batch(vec![insert_reading_log_stmt(&log, &id, user_id)])
            .await?;
        if changes.first().copied().unwrap_or(0) == 0 {
            return Err(DbError::NotFound);
        }
        Ok(id)
    }

    /// `user_id` フィルタ必須。
    pub async fn find_reading_logs(&self, query: QueryBuilder) -> Result<Vec<ReadingLog>, DbError> {
        let rows = self.exec.query(find_reading_logs_stmt(&query)?).await?;
        Ok(rows.iter().filter_map(parse_reading_log).collect())
    }

    /// `user_id` と `id` フィルタ必須。ユーザー自身のログだけを削除する。
    pub async fn delete_reading_logs(&self, query: QueryBuilder) -> Result<u64, DbError> {
        let changes = self
            .exec
            .batch(vec![delete_reading_logs_stmt(&query)?])
            .await?;
        Ok(changes.first().copied().unwrap_or(0))
    }

    // ---------------- laps ----------------

    pub(super) async fn owns_reading_log(
        &self,
        user_id: &str,
        log_id: &str,
    ) -> Result<bool, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(OWNED_LOG_ROW, p![log_id, user_id]))
            .await?;
        Ok(!rows.is_empty())
    }

    /// ログ ID が無ければ新規作成してから、ラップを 1 batch で追加する。
    /// 既存ログに追加する場合は持ち主が user_id であることを要求する (違えば NotFound)。
    pub async fn add_laps_with_user(
        &self,
        reading_log: ReadingLog,
        laps: Vec<Lap>,
        user_id: &str,
    ) -> Result<(), DbError> {
        let mut stmts = Vec::with_capacity(laps.len() + 1);
        let log_id = match reading_log.id.clone() {
            Some(id) => {
                if !self.owns_reading_log(user_id, &id).await? {
                    return Err(DbError::NotFound);
                }
                id
            }
            None => {
                let id = ulid::Ulid::new().to_string();
                stmts.push(insert_reading_log_stmt(&reading_log, &id, user_id));
                id
            }
        };
        let creates_log = !stmts.is_empty();
        stmts.extend(laps.iter().map(|l| insert_lap_stmt(l, &log_id, user_id)));

        let changes = self.exec.batch(stmts).await?;
        if creates_log && changes.first().copied().unwrap_or(0) == 0 {
            return Err(DbError::NotFound);
        }
        Ok(())
    }

    /// ログの持ち主が user_id でなければ空を返す。
    pub async fn find_laps(&self, user_id: &str, log_id: &str) -> Result<Vec<Lap>, DbError> {
        let rows = self.exec.query(find_laps_stmt(user_id, log_id)).await?;
        Ok(rows.iter().filter_map(parse_lap).collect())
    }

    /// 持ち主が user_id のラップだけを削除する。削除した行数を返す。
    pub async fn delete_lap(&self, user_id: &str, id: &str) -> Result<u64, DbError> {
        let changes = self.exec.batch(vec![delete_lap_stmt(user_id, id)]).await?;
        Ok(changes.first().copied().unwrap_or(0))
    }

    // ---------------- timer sessions ----------------

    async fn select_timer(
        &self,
        sql: String,
        params: Vec<super::exec::Param>,
    ) -> Result<Option<TimerSession>, DbError> {
        let rows = self.exec.query(Stmt::new(sql, params)).await?;
        rows.first().map(parse_timer_session).transpose()
    }

    async fn running_timer_session(&self, user_id: &str) -> Result<Option<TimerSession>, DbError> {
        self.select_timer(
            format!("SELECT {} FROM timer_sessions WHERE user_id = ? AND is_saved = 0 AND stop_time IS NULL ORDER BY created_at DESC LIMIT 1", TIMER_COLUMNS),
            p![user_id],
        )
        .await
    }

    /// 進行中のセッションが無ければ作成し、進行中のセッションを返す。
    /// 存在確認と挿入は 1 文なので、同時リクエストでも進行中は 1 つに保たれる。
    pub async fn create_timer_session(&self, user_id: &str) -> Result<TimerSession, DbError> {
        let now = Utc::now().to_rfc3339();
        self.exec
            .batch(vec![Stmt::new(
                "INSERT INTO timer_sessions (id, user_id, start_time, is_saved, created_at, updated_at) \
                 SELECT ?, ?, ?, 0, ?, ? \
                 WHERE NOT EXISTS (SELECT 1 FROM timer_sessions WHERE user_id = ? AND is_saved = 0 AND stop_time IS NULL)",
                p![ulid::Ulid::new().to_string(), user_id, &now, &now, &now, user_id],
            )])
            .await?;
        self.running_timer_session(user_id)
            .await?
            .ok_or_else(|| DbError::Query("Failed to create timer session".to_string()))
    }

    pub async fn stop_timer_session(
        &self,
        session_id: &str,
        user_id: &str,
    ) -> Result<TimerSession, DbError> {
        let now = Utc::now().to_rfc3339();
        self.exec
            .batch(vec![Stmt::new(
                "UPDATE timer_sessions SET stop_time = ?, updated_at = ? WHERE id = ? AND user_id = ? AND stop_time IS NULL AND is_saved = 0",
                p![&now, &now, session_id, user_id],
            )])
            .await?;
        self.get_timer_session(session_id, user_id).await
    }

    pub async fn resume_timer_session(
        &self,
        session_id: &str,
        user_id: &str,
    ) -> Result<TimerSession, DbError> {
        let session = self.get_timer_session(session_id, user_id).await?;
        let now = Utc::now();
        // 停止中なら、stop_time から今までを停止時間として加算する。
        // stop_time が変わっていたら (同時に再開された) 何もしない。
        if let Some(stop) = session.stop_time.as_deref().filter(|_| !session.is_saved) {
            let stopped_at = chrono::DateTime::parse_from_rfc3339(stop)
                .map_err(|e| DbError::Query(format!("Invalid stop_time: {:?}", e)))?;
            let paused = now
                .signed_duration_since(stopped_at)
                .num_milliseconds()
                .max(0);
            self.exec
                .batch(vec![Stmt::new(
                    "UPDATE timer_sessions SET stop_time = NULL, paused_ms = paused_ms + ?, updated_at = ? \
                     WHERE id = ? AND user_id = ? AND is_saved = 0 AND stop_time = ?",
                    p![paused, now.to_rfc3339(), session_id, user_id, stop],
                )])
                .await?;
        }
        self.get_timer_session(session_id, user_id).await
    }

    pub async fn get_timer_session(
        &self,
        session_id: &str,
        user_id: &str,
    ) -> Result<TimerSession, DbError> {
        self.select_timer(
            format!(
                "SELECT {} FROM timer_sessions WHERE id = ? AND user_id = ?",
                TIMER_COLUMNS
            ),
            p![session_id, user_id],
        )
        .await?
        .ok_or(DbError::NotFound)
    }

    pub async fn get_current_timer_session(
        &self,
        user_id: &str,
    ) -> Result<Option<TimerSession>, DbError> {
        self.select_timer(
            format!("SELECT {} FROM timer_sessions WHERE user_id = ? AND is_saved = 0 ORDER BY created_at DESC LIMIT 1", TIMER_COLUMNS),
            p![user_id],
        )
        .await
    }

    /// セッションを保存済みにし、読書ログとラップを作る。全体を 1 batch で実行し、
    /// 未保存の場合だけ書き込む (二重保存では何も書かずエラー)。
    #[allow(clippy::too_many_arguments)]
    pub async fn save_timer_session(
        &self,
        session_id: &str,
        user_id: &str,
        isbn: u64,
        first_page: u16,
        last_page: u16,
        rating: Option<u8>,
        laps: Vec<Lap>,
    ) -> Result<(String, u64), DbError> {
        let session = self.get_timer_session(session_id, user_id).await?;
        if session.is_saved {
            return Err(DbError::Query("Session already saved".to_string()));
        }

        let now = Utc::now();
        // 停止していない (進行中の) セッションは現在時刻までを計測時間とし、停止時間は除く
        let duration_sec = session
            .duration_sec(now)
            .ok_or_else(|| DbError::Query("Invalid session time".to_string()))?;

        let log = ReadingLog {
            id: None,
            isbn,
            created_at: session.start_time.clone(),
            session_duration_sec: duration_sec,
            page: [first_page, last_page],
            rating,
        };
        let log_id = ulid::Ulid::new().to_string();

        // 未保存のセッションがあるときだけログを作る
        let mut insert_log = insert_reading_log_stmt(&log, &log_id, user_id);
        insert_log.sql.push_str(
            " AND EXISTS (SELECT 1 FROM timer_sessions WHERE id = ? AND user_id = ? AND is_saved = 0)",
        );
        insert_log.params.extend(p![session_id, user_id]);

        let mut stmts = vec![insert_log];
        stmts.extend(laps.iter().map(|l| insert_lap_stmt(l, &log_id, user_id)));
        stmts.push(Stmt::new(
            "UPDATE timer_sessions SET is_saved = 1, updated_at = ? WHERE id = ? AND user_id = ? AND is_saved = 0 \
             AND EXISTS (SELECT 1 FROM reading_logs WHERE id = ?)",
            p![now.to_rfc3339(), session_id, user_id, &log_id],
        ));

        let changes = self.exec.batch(stmts).await?;
        if changes.first().copied().unwrap_or(0) == 0 {
            // 本を所持していない、または同時に保存された
            return Err(DbError::NotFound);
        }
        Ok((log_id, duration_sec))
    }

    pub async fn reset_timer_session(&self, user_id: &str) -> Result<(), DbError> {
        self.exec
            .batch(vec![Stmt::new(
                "DELETE FROM timer_sessions WHERE user_id = ? AND is_saved = 0",
                p![user_id],
            )])
            .await
            .map(|_| ())
    }
}

#[cfg(test)]
impl<E: SqlExec> Repo<E> {
    pub(crate) fn exec_for_test(&self) -> &E {
        &self.exec
    }
}
