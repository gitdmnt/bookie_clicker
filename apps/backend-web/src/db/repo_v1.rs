//! REST v1 / MCP 用のリポジトリ操作。すべて user_id を必須引数に取り、
//! SQL 側で持ち主を絞る (他人の行には触れない)。

use bookie_core::domain::{Book, Lap, ReadingLog};
use bookie_core::ports::DbError;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::exec::{SqlExec, Stmt};
use super::repo::{
    insert_lap_stmt, insert_reading_log_stmt, parse_lap, parse_reading_log, Repo, OWNED_LOG_ROW,
};
use crate::p;

/// 所持している本。書誌情報 + 所持記録 (user_books)。
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBook {
    pub isbn: u64,
    pub title: String,
    pub series_title: Option<String>,
    pub authors: Vec<String>,
    pub publisher: String,
    pub year: u32,
    pub page_count: u32,
    pub image_url: String,
    /// 日本十進分類法 (NDC) の分類記号。不明は null
    pub ndc: Option<String>,
    pub added_at: String,
    pub status: Option<String>,
    pub rating: Option<u8>,
}

/// ラップと、それが属する読書ログの ID
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LapRow {
    pub id: String,
    pub reading_log_id: String,
    pub elapsed_ms: u64,
    pub note: Option<String>,
    pub ref_page: Option<u32>,
    pub created_at: String,
}

fn text(row: &Value, key: &str) -> String {
    row.get(key)
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

fn num(row: &Value, key: &str) -> u64 {
    row.get(key).and_then(|v| v.as_u64()).unwrap_or(0)
}

fn parse_library_book(row: &Value) -> Option<LibraryBook> {
    let authors_json = text(row, "authors");
    Some(LibraryBook {
        isbn: row.get("isbn")?.as_u64()?,
        title: row.get("title")?.as_str()?.to_string(),
        series_title: Some(text(row, "series_title")).filter(|s| !s.is_empty()),
        authors: serde_json::from_str(&authors_json).unwrap_or_default(),
        publisher: text(row, "publisher"),
        year: num(row, "year") as u32,
        page_count: num(row, "page_count") as u32,
        image_url: text(row, "image_url"),
        ndc: row.get("ndc").and_then(|v| v.as_str()).map(String::from),
        added_at: row.get("added_at")?.as_str()?.to_string(),
        status: row.get("status").and_then(|v| v.as_str()).map(String::from),
        rating: row
            .get("user_rating")
            .and_then(|v| v.as_u64())
            .map(|r| r as u8),
    })
}

/// `LIKE` のワイルドカードを無効にする (ESCAPE '\')
fn like_pattern(q: &str) -> String {
    let escaped = q
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{}%", escaped)
}

const LIBRARY_SELECT: &str = "SELECT bm.isbn, bm.title, bm.series_title, bm.authors, bm.publisher, bm.year, bm.page_count, bm.image_url, bm.ndc, \
     ub.added_at, ub.status, ub.rating AS user_rating \
     FROM books_master bm JOIN user_books ub ON ub.isbn = bm.isbn WHERE ub.user_id = ?";

fn page_params(page: Option<(u32, u32)>) -> Vec<super::exec::Param> {
    // SQLite は LIMIT -1 で無制限
    match page {
        Some((limit, offset)) => p![limit, offset],
        None => p![-1i64, 0i64],
    }
}

impl<E: SqlExec> Repo<E> {
    pub async fn admin_list_books(
        &self,
        q: &str,
        limit: u32,
        offset: u32,
    ) -> Result<Vec<Book>, DbError> {
        let pat = like_pattern(q);
        let rows = self.exec.query(Stmt::new(
            "SELECT * FROM books_master WHERE title LIKE ? ESCAPE '\\' OR authors LIKE ? ESCAPE '\\' OR CAST(isbn AS TEXT) LIKE ? ESCAPE '\\' ORDER BY title, isbn LIMIT ? OFFSET ?",
            p![&pat, &pat, &pat, limit, offset],
        )).await?;
        Ok(rows.iter().filter_map(super::repo::parse_book).collect())
    }

    pub async fn admin_update_book(
        &self,
        isbn: u64,
        fields: Vec<(&'static str, super::exec::Param)>,
    ) -> Result<u64, DbError> {
        if fields.iter().any(|(name, _)| {
            !matches!(
                *name,
                "title"
                    | "series_title"
                    | "authors"
                    | "publisher"
                    | "year"
                    | "page_count"
                    | "image_url"
            )
        }) {
            return Err(DbError::Query("Invalid book field".into()));
        }
        if fields.is_empty() {
            return Ok(u64::from(self.find_master_book(isbn).await?.is_some()));
        }
        let sql = format!(
            "UPDATE books_master SET {} WHERE isbn = ?",
            fields
                .iter()
                .map(|(name, _)| format!("{} = ?", name))
                .collect::<Vec<_>>()
                .join(", ")
        );
        let mut params = fields
            .into_iter()
            .map(|(_, value)| value)
            .collect::<Vec<_>>();
        params.extend(p![isbn]);
        Ok(self
            .exec
            .batch(vec![Stmt::new(sql, params)])
            .await?
            .first()
            .copied()
            .unwrap_or(0))
    }

    /// 共有の書誌マスタから 1 冊引く (ユーザーデータではない)。
    pub async fn find_master_book(&self, isbn: u64) -> Result<Option<Book>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                "SELECT * FROM books_master WHERE isbn = ?",
                p![isbn],
            ))
            .await?;
        Ok(rows.first().and_then(super::repo::parse_book))
    }

    /// 共有の書誌マスタを ISBN 一致またはタイトル、シリーズ名、著者の部分一致で引く。
    /// ISBN 一致を先頭にし、最大 `limit` 件。ユーザーデータは含まない。
    pub async fn search_master_books(
        &self,
        isbn: Option<u64>,
        q: Option<&str>,
        limit: u32,
    ) -> Result<Vec<Book>, DbError> {
        let mut conds = Vec::new();
        let mut params = p![];
        if let Some(isbn) = isbn {
            conds.push("isbn = ?");
            params.extend(p![isbn]);
        }
        if let Some(q) = q.filter(|q| !q.is_empty()) {
            conds.push("title LIKE ? ESCAPE '\\' OR series_title LIKE ? ESCAPE '\\' OR authors LIKE ? ESCAPE '\\'");
            let pat = like_pattern(q);
            params.extend(p![&pat, &pat, &pat]);
        }
        if conds.is_empty() {
            return Ok(Vec::new());
        }
        let sql = format!(
            "SELECT * FROM books_master WHERE {} ORDER BY isbn = ? DESC, title, isbn LIMIT ?",
            conds.join(" OR ")
        );
        params.extend(p![isbn.unwrap_or(0), limit]);
        let rows = self.exec.query(Stmt::new(sql, params)).await?;
        Ok(rows.iter().filter_map(super::repo::parse_book).collect())
    }

    /// 所持している本。`q` があればタイトル、著者、出版社の部分一致で絞る。
    /// `page` が `None` なら全件。
    pub async fn list_library_books(
        &self,
        user_id: &str,
        q: Option<&str>,
        page: Option<(u32, u32)>,
    ) -> Result<Vec<LibraryBook>, DbError> {
        let mut sql = LIBRARY_SELECT.to_string();
        let mut params = p![user_id];
        if let Some(q) = q.filter(|q| !q.is_empty()) {
            sql.push_str(
                " AND (bm.title LIKE ? ESCAPE '\\' OR bm.authors LIKE ? ESCAPE '\\' OR bm.publisher LIKE ? ESCAPE '\\')",
            );
            let pat = like_pattern(q);
            params.extend(p![&pat, &pat, &pat]);
        }
        sql.push_str(" ORDER BY ub.added_at DESC, bm.isbn LIMIT ? OFFSET ?");
        params.extend(page_params(page));
        let rows = self.exec.query(Stmt::new(sql, params)).await?;
        Ok(rows.iter().filter_map(parse_library_book).collect())
    }

    /// 所持している本を 1 冊返す。
    pub async fn get_library_book(
        &self,
        user_id: &str,
        isbn: u64,
    ) -> Result<Option<LibraryBook>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                format!("{} AND ub.isbn = ?", LIBRARY_SELECT),
                p![user_id, isbn],
            ))
            .await?;
        Ok(rows.first().and_then(parse_library_book))
    }

    /// 表紙が未登録 (空) で、`user_id` が所持している本の表紙 URL を設定する。
    /// 共有の書誌マスタなので、既にある表紙は上書きしない。変更行数 (0 か 1) を返す。
    pub async fn set_cover_if_empty(
        &self,
        user_id: &str,
        isbn: u64,
        image_url: &str,
    ) -> Result<u64, DbError> {
        let changes = self
            .exec
            .batch(vec![Stmt::new(
                "UPDATE books_master SET image_url = ? WHERE isbn = ? AND (image_url IS NULL OR image_url = '') AND EXISTS (SELECT 1 FROM user_books WHERE user_id = ? AND isbn = ?)",
                p![image_url, isbn, user_id, isbn],
            )])
            .await?;
        Ok(changes.first().copied().unwrap_or(0))
    }

    pub async fn replace_external_cover(
        &self,
        isbn: u64,
        previous_url: &str,
        url: &str,
    ) -> Result<u64, DbError> {
        let changes = self.exec.batch(vec![Stmt::new(
            "UPDATE books_master SET image_url = ? WHERE isbn = ? AND COALESCE(image_url, '') = ? AND COALESCE(image_url, '') NOT LIKE '/covers/%'",
            p![url, isbn, previous_url],
        )]).await?;
        Ok(changes.first().copied().unwrap_or(0))
    }

    pub async fn count_library_books(&self, user_id: &str) -> Result<u64, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                "SELECT COUNT(*) AS n FROM user_books WHERE user_id = ?",
                p![user_id],
            ))
            .await?;
        Ok(rows.first().map(|r| num(r, "n")).unwrap_or(0))
    }

    /// 読書ログを新しい順に返す。`isbn` で絞れる。`page` が `None` なら全件。
    pub async fn list_reading_logs_page(
        &self,
        user_id: &str,
        isbn: Option<u64>,
        page: Option<(u32, u32)>,
    ) -> Result<Vec<ReadingLog>, DbError> {
        let mut sql = "SELECT rl.id AS id, ub.isbn AS isbn, rl.created_at, rl.session_duration_sec, rl.page_start, rl.page_end, rl.rating \
                       FROM reading_logs rl JOIN user_books ub ON rl.user_book_id = ub.id WHERE ub.user_id = ?"
            .to_string();
        let mut params = p![user_id];
        if let Some(isbn) = isbn {
            sql.push_str(" AND ub.isbn = ?");
            params.extend(p![isbn]);
        }
        sql.push_str(" ORDER BY rl.created_at DESC, rl.id DESC LIMIT ? OFFSET ?");
        params.extend(page_params(page));
        let rows = self.exec.query(Stmt::new(sql, params)).await?;
        Ok(rows.iter().filter_map(parse_reading_log).collect())
    }

    pub async fn get_reading_log(
        &self,
        user_id: &str,
        id: &str,
    ) -> Result<Option<ReadingLog>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                "SELECT rl.id AS id, ub.isbn AS isbn, rl.created_at, rl.session_duration_sec, rl.page_start, rl.page_end, rl.rating \
                 FROM reading_logs rl JOIN user_books ub ON rl.user_book_id = ub.id WHERE ub.user_id = ? AND rl.id = ?",
                p![user_id, id],
            ))
            .await?;
        Ok(rows.first().and_then(parse_reading_log))
    }

    /// 読書ログとラップを 1 batch で作る。本を所持していなければ NotFound。
    /// ログの ID (未指定なら新規採番) を返す。
    pub async fn create_reading_log(
        &self,
        user_id: &str,
        log: &ReadingLog,
        laps: &[Lap],
    ) -> Result<String, DbError> {
        let id = log
            .id
            .clone()
            .unwrap_or_else(|| ulid::Ulid::new().to_string());
        let mut stmts = vec![insert_reading_log_stmt(log, &id, user_id)];
        stmts.extend(laps.iter().map(|l| insert_lap_stmt(l, &id, user_id)));
        let changes = self.exec.batch(stmts).await?;
        if changes.first().copied().unwrap_or(0) == 0 {
            return Err(DbError::NotFound);
        }
        Ok(id)
    }

    /// 自分の読書ログの内容を置き換える (ISBN は変えない)。無ければ false。
    pub async fn update_reading_log(
        &self,
        user_id: &str,
        id: &str,
        log: &ReadingLog,
    ) -> Result<bool, DbError> {
        let changes = self
            .exec
            .batch(vec![Stmt::new(
                "UPDATE reading_logs SET created_at = ?, session_duration_sec = ?, page_start = ?, page_end = ?, rating = ? \
                 WHERE id = ? AND user_book_id IN (SELECT id FROM user_books WHERE user_id = ?)",
                p![
                    &log.created_at,
                    log.session_duration_sec,
                    log.page[0],
                    log.page[1],
                    log.rating,
                    id,
                    user_id,
                ],
            )])
            .await?;
        Ok(changes.first().copied().unwrap_or(0) > 0)
    }

    /// 自分の読書ログを削除する (ラップは外部キーで連鎖削除)。無ければ false。
    pub async fn delete_reading_log(&self, user_id: &str, id: &str) -> Result<bool, DbError> {
        let changes = self
            .exec
            .batch(vec![Stmt::new(
                "DELETE FROM reading_logs WHERE id = ? AND user_book_id IN (SELECT id FROM user_books WHERE user_id = ?)",
                p![id, user_id],
            )])
            .await?;
        Ok(changes.first().copied().unwrap_or(0) > 0)
    }

    /// 既存の自分の読書ログにラップを追加する。持ち主が違う / 無ければ NotFound。
    /// 追加したラップ (採番した ID 入り) を返す。
    pub async fn add_laps_to_log(
        &self,
        user_id: &str,
        log_id: &str,
        laps: Vec<Lap>,
    ) -> Result<Vec<Lap>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(OWNED_LOG_ROW, p![log_id, user_id]))
            .await?;
        if rows.is_empty() {
            return Err(DbError::NotFound);
        }
        let laps: Vec<Lap> = laps
            .into_iter()
            .map(|mut l| {
                l.id.get_or_insert_with(|| ulid::Ulid::new().to_string());
                l
            })
            .collect();
        if !laps.is_empty() {
            let stmts = laps
                .iter()
                .map(|l| insert_lap_stmt(l, log_id, user_id))
                .collect();
            self.exec.batch(stmts).await?;
        }
        Ok(laps)
    }

    /// 自分の全ラップ (読書ログ ID 付き)
    pub async fn list_all_laps(&self, user_id: &str) -> Result<Vec<LapRow>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                "SELECT l.id, l.reading_log_id, l.elapsed_ms, l.note, l.ref_page, l.created_at FROM laps l \
                 JOIN reading_logs rl ON l.reading_log_id = rl.id \
                 JOIN user_books ub ON rl.user_book_id = ub.id \
                 WHERE ub.user_id = ? ORDER BY l.created_at, l.id",
                p![user_id],
            ))
            .await?;
        Ok(rows
            .iter()
            .filter_map(|row| {
                let lap = parse_lap(row)?;
                Some(LapRow {
                    id: lap.id?,
                    reading_log_id: row.get("reading_log_id")?.as_str()?.to_string(),
                    elapsed_ms: lap.elapsed_ms,
                    note: lap.note,
                    ref_page: lap.ref_page,
                    created_at: lap.created_at,
                })
            })
            .collect())
    }
}
