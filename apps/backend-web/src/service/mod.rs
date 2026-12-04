//! サービス層。REST v1 と MCP の両方がこの層だけを呼ぶ。
//!
//! `Service` は認証済みの `Principal` と `Repo` を束ねる。メソッドは冒頭でスコープを確認し、
//! SQL には必ず `principal.user_id()` を渡す。ハンドラ側で user_id を扱う必要は無い。

mod amazon;
mod cover;
mod cover_upload;
mod export;
mod openbd;
pub(crate) use cover::allowed_url;
mod stats;
#[cfg(test)]
pub(crate) mod tests;

use bookie_core::application::book_search::search_book_by_isbn;
use bookie_core::application::isdn::fetch_book_by_isdn;
use bookie_core::domain::{is_isdn, is_manual_id, manual_id_from, Book, Isbn, Lap, ReadingLog};
use bookie_core::ports::{DbError, HttpClient};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Deserializer, Serialize};

use crate::api_token::{generate_token, ApiToken, Scope, Scopes};
use crate::db::exec::SqlExec;
use crate::db::repo::Repo;
use crate::db::repo_v1::LibraryBook;

fn merge_book(target: &mut Book, source: Book) {
    if target.title.is_empty() {
        target.title = source.title;
    }
    if target.series_title.as_deref().unwrap_or("").is_empty() {
        target.series_title = source.series_title;
    }
    if target.authors.is_empty() {
        target.authors = source.authors;
    }
    if target.publisher.is_empty() {
        target.publisher = source.publisher;
    }
    if target.year == 0 {
        target.year = source.year;
    }
    if target.page_count == 0 {
        target.page_count = source.page_count;
    }
    if target.image_url.is_empty() {
        target.image_url = source.image_url;
    }
    if target.ndc.is_none() {
        target.ndc = source.ndc;
    }
}
use crate::principal::Principal;

pub use cover_upload::{cover_url, is_valid_cover_key, sniff_image, CoverStore, MAX_COVER_BYTES};
pub use export::{Export, ExportFormat};
pub use stats::Stats;

pub const DEFAULT_LIMIT: u32 = 50;
pub const MAX_LIMIT: u32 = 200;
const MAX_LAPS_PER_REQUEST: usize = 500;
/// 1 セッション / 1 ラップの時間の上限 (7 日)。桁違いの入力を弾く。
const MAX_DURATION_SEC: u64 = 7 * 24 * 3600;
const MAX_NAME_LEN: usize = 64;

// ================================================================
// Errors
// ================================================================

#[derive(Debug, Clone, PartialEq)]
pub enum ServiceError {
    BadRequest(String),
    /// 必要なスコープが無い
    Forbidden(Scope),
    /// ブラウザのログインセッションが必要 (API トークンでは不可)
    SessionRequired,
    NotFound(String),
    Conflict(String),
    /// 本文が大きすぎる
    PayloadTooLarge(String),
    /// NDL など外部サービスの失敗
    Upstream(String),
    /// 内部エラー。詳細はクライアントに返さない。
    Internal(String),
}

impl ServiceError {
    pub fn status(&self) -> u16 {
        match self {
            ServiceError::BadRequest(_) => 400,
            ServiceError::Forbidden(_) | ServiceError::SessionRequired => 403,
            ServiceError::NotFound(_) => 404,
            ServiceError::Conflict(_) => 409,
            ServiceError::PayloadTooLarge(_) => 413,
            ServiceError::Upstream(_) => 502,
            ServiceError::Internal(_) => 500,
        }
    }

    pub fn code(&self) -> &'static str {
        match self {
            ServiceError::BadRequest(_) => "bad_request",
            ServiceError::Forbidden(_) => "insufficient_scope",
            ServiceError::SessionRequired => "session_required",
            ServiceError::NotFound(_) => "not_found",
            ServiceError::Conflict(_) => "conflict",
            ServiceError::PayloadTooLarge(_) => "payload_too_large",
            ServiceError::Upstream(_) => "upstream_error",
            ServiceError::Internal(_) => "internal_error",
        }
    }

    /// クライアントに見せてよいメッセージ
    pub fn message(&self) -> String {
        match self {
            ServiceError::BadRequest(m)
            | ServiceError::NotFound(m)
            | ServiceError::Conflict(m)
            | ServiceError::PayloadTooLarge(m)
            | ServiceError::Upstream(m) => m.clone(),
            ServiceError::Forbidden(scope) => {
                format!("This token lacks the '{}' scope", scope.as_str())
            }
            ServiceError::SessionRequired => {
                "This operation requires a login session, not an API token".to_string()
            }
            ServiceError::Internal(_) => "Internal error".to_string(),
        }
    }
}

impl From<DbError> for ServiceError {
    fn from(e: DbError) -> Self {
        match e {
            DbError::NotFound => ServiceError::NotFound("Not found".to_string()),
            DbError::UniqueConstraint(m) => ServiceError::Conflict(m),
            other => ServiceError::Internal(other.to_string()),
        }
    }
}

pub type ServiceResult<T> = Result<T, ServiceError>;

fn bad(msg: impl Into<String>) -> ServiceError {
    ServiceError::BadRequest(msg.into())
}

// ================================================================
// Request / response types (REST と MCP で共通)
// ================================================================

/// ISBN のない本に振る内部 ID を新しく作る
pub fn new_manual_id() -> u64 {
    manual_id_from(ulid::Ulid::new().random() as u64)
}

/// ISBN。JSON の数値でも文字列でも受け取り、ISBN-10/13 と ISDN ("ISDN" 接頭辞付きも可) を検証して ISBN-13 の数値にする。
/// ISBN のない本の内部 ID (`is_manual_id`) もそのまま通す。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct IsbnArg(pub u64);

impl<'de> Deserialize<'de> for IsbnArg {
    fn deserialize<D: Deserializer<'de>>(de: D) -> Result<Self, D::Error> {
        use serde::de::{Error, Visitor};
        struct V;
        impl Visitor<'_> for V {
            type Value = IsbnArg;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("an ISBN as a string or number")
            }
            fn visit_u64<E: Error>(self, v: u64) -> Result<IsbnArg, E> {
                if is_manual_id(v) {
                    return Ok(IsbnArg(v));
                }
                self.visit_str(&v.to_string())
            }
            fn visit_str<E: Error>(self, v: &str) -> Result<IsbnArg, E> {
                if let Some(id) = v.parse::<u64>().ok().filter(|n| is_manual_id(*n)) {
                    return Ok(IsbnArg(id));
                }
                Isbn::parse(v)
                    .map(|i| IsbnArg(i.value()))
                    .map_err(|e| E::custom(format!("Invalid ISBN: {}", e)))
            }
        }
        de.deserialize_any(V)
    }
}

/// `null` と「キー無し」を区別する (`rating: null` で評価を消す)
fn double_option<'de, T: Deserialize<'de>, D: Deserializer<'de>>(
    de: D,
) -> Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(de).map(Some)
}

/// 件数の上限が無い一覧 (ラップなど)
#[derive(Debug, Clone, Serialize)]
pub struct Items<T> {
    pub items: Vec<T>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Page<T> {
    pub items: Vec<T>,
    pub limit: u32,
    pub offset: u32,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SearchBooksArgs {
    pub isbn: Option<IsbnArg>,
    /// タイトル、シリーズ名、著者の部分一致 (自前の書誌マスタだけを引く)
    pub q: Option<String>,
}

/// 書誌検索 1 回で返す最大件数と、マスタに書き込む NDL 結果の最大件数
const SEARCH_LIMIT: u32 = 20;

/// 本の追加。`title` を省けば書誌マスタ → NDL の順で書誌情報を補う。
/// `isbn` を省くと ISBN のない本の手入力登録になり、`title` が必須 (内部 ID を振る)。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewBook {
    pub isbn: Option<IsbnArg>,
    pub title: Option<String>,
    pub series_title: Option<String>,
    pub authors: Option<Vec<String>>,
    pub publisher: Option<String>,
    pub year: Option<u32>,
    pub page_count: Option<u32>,
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct ListBooksArgs {
    /// タイトル、著者、出版社の部分一致
    pub q: Option<String>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct ListLogsArgs {
    pub isbn: Option<IsbnArg>,
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewLap {
    pub elapsed_ms: u64,
    pub note: Option<String>,
    pub ref_page: Option<u32>,
    pub created_at: Option<String>,
}

/// 読書セッションの記録。形は `ReadingLog` (id 以外) と同じ。
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewReadingLog {
    pub isbn: IsbnArg,
    pub created_at: Option<String>,
    pub session_duration_sec: u64,
    pub page: [u16; 2],
    pub rating: Option<u8>,
    #[serde(default)]
    pub laps: Vec<NewLap>,
}

/// 読書セッションの部分更新。キーを省いた項目は変えない。ISBN は変えられない。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadingLogPatch {
    pub created_at: Option<String>,
    pub session_duration_sec: Option<u64>,
    pub page: Option<[u16; 2]>,
    #[serde(default, deserialize_with = "double_option")]
    pub rating: Option<Option<u8>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewApiToken {
    pub name: String,
    pub scopes: Scopes,
    /// 省略で無期限
    pub expires_in_days: Option<u32>,
}

/// 発行直後の 1 度だけ返す。`token` が平文。
#[derive(Debug, Clone, Serialize)]
pub struct IssuedToken {
    pub token: String,
    #[serde(flatten)]
    pub meta: ApiToken,
}

// ================================================================
// Service
// ================================================================

pub struct Service<'a, E: SqlExec> {
    repo: &'a Repo<E>,
    principal: &'a Principal,
}

fn page_of(limit: Option<u32>, offset: Option<u32>) -> (u32, u32) {
    (
        limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT),
        offset.unwrap_or(0),
    )
}

/// RFC 3339 を検証し、`+00:00` 形式 (フロントの Temporal が読める形) にそろえる。
fn normalize_time(s: &str) -> ServiceResult<String> {
    DateTime::parse_from_rfc3339(s)
        .map(|t| t.to_rfc3339())
        .map_err(|_| bad(format!("Invalid RFC 3339 timestamp: {}", s)))
}

fn check_log(log: &ReadingLog) -> ServiceResult<()> {
    log.validate().map_err(bad)?;
    if log.session_duration_sec > MAX_DURATION_SEC {
        return Err(bad("sessionDurationSec is too large"));
    }
    Ok(())
}
fn has_complete_bibliography(book: &Book) -> bool {
    !book.image_url.is_empty() && book.page_count > 0 && book.year > 0
}

impl<'a, E: SqlExec> Service<'a, E> {
    pub fn new(repo: &'a Repo<E>, principal: &'a Principal) -> Self {
        Self { repo, principal }
    }

    pub fn principal(&self) -> &Principal {
        self.principal
    }

    fn require(&self, scope: Scope) -> ServiceResult<()> {
        if self.principal.has(scope) {
            Ok(())
        } else {
            Err(ServiceError::Forbidden(scope))
        }
    }

    fn require_session(&self) -> ServiceResult<()> {
        if self.principal.is_session() {
            Ok(())
        } else {
            Err(ServiceError::SessionRequired)
        }
    }

    fn uid(&self) -> &str {
        self.principal.user_id()
    }

    // ---------------- books ----------------

    /// 検索条件から書誌を返す。
    pub async fn search_books<H: HttpClient>(
        &self,
        http: &H,
        args: SearchBooksArgs,
    ) -> ServiceResult<Vec<Book>> {
        self.require(Scope::Read)?;
        let isbn = args.isbn.map(|i| i.0);
        let q = args.q.as_deref().map(str::trim).filter(|q| !q.is_empty());
        if isbn.is_none() && q.is_none() {
            return Err(bad("isbn or q is required"));
        }
        let mut found = self.repo.search_master_books(isbn, q, SEARCH_LIMIT).await?;
        let Some(isbn) = isbn.filter(|i| !is_manual_id(*i)) else {
            return Ok(found);
        };
        if is_isdn(isbn) && found.iter().any(|b| b.isbn == isbn) {
            return Ok(found);
        }
        if found
            .iter()
            .any(|b| b.isbn == isbn && has_complete_bibliography(b))
        {
            return Ok(found);
        }
        match self.lookup_external(http, isbn).await {
            Ok(mut books) => {
                books.truncate(SEARCH_LIMIT as usize);
                let now = Utc::now().to_rfc3339();
                for b in books.iter_mut() {
                    b.created_at.get_or_insert_with(|| now.clone());
                }
                self.repo.upsert_books_master(&books).await?;
                found = self
                    .repo
                    .search_master_books(isbn.into(), q, SEARCH_LIMIT)
                    .await?;
            }
            Err(e) if found.is_empty() => return Err(e),
            Err(_) => {}
        }
        Ok(found)
    }

    /// 本の識別子から外部書誌を返す。
    async fn lookup_external<H: HttpClient>(
        &self,
        http: &H,
        isbn: u64,
    ) -> ServiceResult<Vec<Book>> {
        if is_isdn(isbn) {
            return Ok(fetch_book_by_isdn(isbn, http).await.into_iter().collect());
        }
        let mut result = http
            .get_text(&format!("https://api.openbd.jp/v1/get?isbn={isbn}"))
            .await
            .ok()
            .and_then(|text| openbd::parse(isbn, &text));
        let needs_more = result.as_ref().map_or(true, |b| {
            b.series_title.is_none()
                || b.authors.is_empty()
                || b.publisher.is_empty()
                || b.year == 0
                || b.page_count == 0
                || b.image_url.is_empty()
        });
        // NDC は openBD に無いので、書誌が揃っていても国立国会図書館は引く。
        // 揃っているときは書誌を混ぜず NDC だけ取る。失敗は無視する。
        let ndl: Vec<Book> = search_book_by_isbn(&isbn.to_string(), http)
            .await
            .unwrap_or_default()
            .into_iter()
            .filter(|b| b.isbn == isbn)
            .collect();
        if needs_more {
            for mut b in ndl {
                b.image_url.clear();
                if let Some(current) = result.as_mut() {
                    merge_book(current, b);
                } else {
                    result = Some(b);
                }
            }
        } else if let Some(current) = result.as_mut() {
            current.ndc = ndl.into_iter().find_map(|b| b.ndc);
        }
        if result
            .as_ref()
            .map_or(true, |b| b.page_count == 0 || b.image_url.is_empty())
        {
            if let Some(asin) = amazon::isbn10(isbn) {
                if let Some(b) = http
                    .get_text(&format!("https://www.amazon.co.jp/dp/{asin}"))
                    .await
                    .ok()
                    .and_then(|html| amazon::parse(isbn, &html))
                {
                    if let Some(current) = result.as_mut() {
                        merge_book(current, b);
                    } else if !b.title.is_empty() {
                        result = Some(b);
                    }
                }
            }
        }
        Ok(result.into_iter().collect())
    }

    /// 本棚に本を追加する。
    pub async fn add_book<H: HttpClient>(
        &self,
        http: &H,
        new: NewBook,
    ) -> ServiceResult<LibraryBook> {
        self.require(Scope::Write)?;
        let title = new.title.filter(|t| !t.trim().is_empty());
        let isbn = match new.isbn {
            Some(i) => i.0,
            None if title.is_some() => new_manual_id(),
            None => return Err(bad("title is required when isbn is omitted")),
        };
        let book = match title {
            Some(title) => Book {
                isbn,
                title,
                series_title: new.series_title.filter(|s| !s.is_empty()),
                authors: new.authors.unwrap_or_default(),
                publisher: new.publisher.unwrap_or_default(),
                year: new.year.unwrap_or(0),
                page_count: new.page_count.unwrap_or(0),
                image_url: new.image_url.unwrap_or_default(),
                ndc: None,
                created_at: None,
            },
            None => match self.repo.find_master_book(isbn).await? {
                Some(book) => book,
                None => {
                    let mut book = self
                        .lookup_external(http, isbn)
                        .await?
                        .into_iter()
                        .next()
                        .ok_or_else(|| {
                            ServiceError::NotFound(format!("No book found for ISBN {}", isbn))
                        })?;
                    book.isbn = isbn;
                    book
                }
            },
        };
        self.repo
            .add_book_with_user(book, self.uid())
            .await
            .map_err(|e| match e {
                DbError::UniqueConstraint(_) => {
                    ServiceError::Conflict("This book is already in your library".to_string())
                }
                other => other.into(),
            })?;
        self.repo
            .get_library_book(self.uid(), isbn)
            .await?
            .ok_or_else(|| ServiceError::Internal("Added book not found".to_string()))
    }

    pub async fn list_books(&self, args: ListBooksArgs) -> ServiceResult<Page<LibraryBook>> {
        self.require(Scope::Read)?;
        let (limit, offset) = page_of(args.limit, args.offset);
        let items = self
            .repo
            .list_library_books(self.uid(), args.q.as_deref(), Some((limit, offset)))
            .await?;
        Ok(Page {
            items,
            limit,
            offset,
        })
    }

    // ---------------- reading logs ----------------

    pub async fn create_reading_log(&self, new: NewReadingLog) -> ServiceResult<ReadingLog> {
        self.require(Scope::Write)?;
        if new.laps.len() > MAX_LAPS_PER_REQUEST {
            return Err(bad("Too many laps"));
        }
        let created_at = match &new.created_at {
            Some(t) => normalize_time(t)?,
            None => Utc::now().to_rfc3339(),
        };
        let mut log = ReadingLog {
            id: None,
            isbn: new.isbn.0,
            created_at,
            session_duration_sec: new.session_duration_sec,
            page: new.page,
            rating: new.rating,
        };
        check_log(&log)?;
        let laps = new
            .laps
            .into_iter()
            .map(|l| self.build_lap(l))
            .collect::<ServiceResult<Vec<_>>>()?;
        let id = self
            .repo
            .create_reading_log(self.uid(), &log, &laps)
            .await
            .map_err(|e| match e {
                DbError::NotFound => ServiceError::NotFound(
                    "This book is not in your library; add it first".to_string(),
                ),
                other => other.into(),
            })?;
        log.id = Some(id);
        Ok(log)
    }

    fn build_lap(&self, new: NewLap) -> ServiceResult<Lap> {
        if new.elapsed_ms > MAX_DURATION_SEC * 1000 {
            return Err(bad("elapsedMs is too large"));
        }
        let created_at = match &new.created_at {
            Some(t) => normalize_time(t)?,
            None => Utc::now().to_rfc3339(),
        };
        Ok(Lap {
            id: None,
            elapsed_ms: new.elapsed_ms,
            note: new.note.filter(|n| !n.is_empty()),
            ref_page: new.ref_page,
            created_at,
        })
    }

    pub async fn list_reading_logs(&self, args: ListLogsArgs) -> ServiceResult<Page<ReadingLog>> {
        self.require(Scope::Read)?;
        let (limit, offset) = page_of(args.limit, args.offset);
        let items = self
            .repo
            .list_reading_logs_page(self.uid(), args.isbn.map(|i| i.0), Some((limit, offset)))
            .await?;
        Ok(Page {
            items,
            limit,
            offset,
        })
    }

    pub async fn get_reading_log(&self, id: &str) -> ServiceResult<ReadingLog> {
        self.require(Scope::Read)?;
        self.find_log(id).await
    }

    async fn find_log(&self, id: &str) -> ServiceResult<ReadingLog> {
        self.repo
            .get_reading_log(self.uid(), id)
            .await?
            .ok_or_else(|| ServiceError::NotFound("Reading log not found".to_string()))
    }

    pub async fn update_reading_log(
        &self,
        id: &str,
        patch: ReadingLogPatch,
    ) -> ServiceResult<ReadingLog> {
        self.require(Scope::Write)?;
        let mut log = self.find_log(id).await?;
        if let Some(t) = &patch.created_at {
            log.created_at = normalize_time(t)?;
        }
        if let Some(d) = patch.session_duration_sec {
            log.session_duration_sec = d;
        }
        if let Some(page) = patch.page {
            log.page = page;
        }
        if let Some(rating) = patch.rating {
            log.rating = rating;
        }
        check_log(&log)?;
        if !self.repo.update_reading_log(self.uid(), id, &log).await? {
            return Err(ServiceError::NotFound("Reading log not found".to_string()));
        }
        Ok(log)
    }

    pub async fn delete_reading_log(&self, id: &str) -> ServiceResult<()> {
        self.require(Scope::Write)?;
        if self.repo.delete_reading_log(self.uid(), id).await? {
            Ok(())
        } else {
            Err(ServiceError::NotFound("Reading log not found".to_string()))
        }
    }

    // ---------------- laps ----------------

    pub async fn list_laps(&self, log_id: &str) -> ServiceResult<Items<Lap>> {
        self.require(Scope::Read)?;
        self.find_log(log_id).await?;
        Ok(Items {
            items: self.repo.find_laps(self.uid(), log_id).await?,
        })
    }

    pub async fn add_laps(&self, log_id: &str, laps: Vec<NewLap>) -> ServiceResult<Items<Lap>> {
        self.require(Scope::Write)?;
        if laps.len() > MAX_LAPS_PER_REQUEST {
            return Err(bad("Too many laps"));
        }
        let laps = laps
            .into_iter()
            .map(|l| self.build_lap(l))
            .collect::<ServiceResult<Vec<_>>>()?;
        let items = self
            .repo
            .add_laps_to_log(self.uid(), log_id, laps)
            .await
            .map_err(|e| match e {
                DbError::NotFound => ServiceError::NotFound("Reading log not found".to_string()),
                other => other.into(),
            })?;
        Ok(Items { items })
    }

    pub async fn delete_lap(&self, lap_id: &str) -> ServiceResult<()> {
        self.require(Scope::Write)?;
        if self.repo.delete_lap(self.uid(), lap_id).await? > 0 {
            Ok(())
        } else {
            Err(ServiceError::NotFound("Lap not found".to_string()))
        }
    }

    // ---------------- stats / export ----------------

    pub async fn get_stats(&self) -> ServiceResult<Stats> {
        self.require(Scope::Read)?;
        let books = self.repo.count_library_books(self.uid()).await?;
        let logs = self
            .repo
            .list_reading_logs_page(self.uid(), None, None)
            .await?;
        Ok(stats::compute(books, &logs, Utc::now()))
    }

    pub async fn export(&self) -> ServiceResult<Export> {
        self.require(Scope::Export)?;
        let uid = self.uid();
        Ok(Export {
            format_version: export::FORMAT_VERSION,
            exported_at: Utc::now().to_rfc3339(),
            books: self.repo.list_library_books(uid, None, None).await?,
            reading_logs: self.repo.list_reading_logs_page(uid, None, None).await?,
            laps: self.repo.list_all_laps(uid).await?,
        })
    }

    // ---------------- API tokens ----------------
    // トークンの発行、失効は Web UI (セッション) からだけ。漏れたトークンから別のトークンを
    // 作らせないため、ここでも `require_session` で API トークンの Principal を拒否する。

    pub async fn list_tokens(&self) -> ServiceResult<Items<ApiToken>> {
        self.require_session()?;
        Ok(Items {
            items: self.repo.list_api_tokens(self.uid()).await?,
        })
    }

    pub async fn issue_token(&self, new: NewApiToken) -> ServiceResult<IssuedToken> {
        self.require_session()?;
        let name = new.name.trim();
        if name.is_empty() || name.chars().count() > MAX_NAME_LEN {
            return Err(bad(format!(
                "name must be 1 to {} characters",
                MAX_NAME_LEN
            )));
        }
        if new.scopes.is_empty() {
            return Err(bad("At least one scope is required"));
        }
        let now = Utc::now();
        let expires_at = match new.expires_in_days {
            Some(0) => return Err(bad("expiresInDays must be positive")),
            Some(days) => {
                Some((now + chrono::Duration::days(i64::from(days.min(3650)))).to_rfc3339())
            }
            None => None,
        };
        let generated = generate_token();
        let meta = self
            .repo
            .create_api_token(
                self.uid(),
                name,
                new.scopes,
                &generated.hash,
                &generated.prefix,
                expires_at.as_deref(),
                &now.to_rfc3339(),
            )
            .await?
            .ok_or_else(|| {
                ServiceError::Conflict(format!(
                    "Too many active tokens (max {})",
                    crate::api_token::MAX_TOKENS_PER_USER
                ))
            })?;
        Ok(IssuedToken {
            token: generated.plaintext,
            meta,
        })
    }

    pub async fn revoke_token(&self, id: &str) -> ServiceResult<()> {
        self.require_session()?;
        let now = Utc::now().to_rfc3339();
        if self.repo.revoke_api_token(self.uid(), id, &now).await? {
            Ok(())
        } else {
            Err(ServiceError::NotFound("Token not found".to_string()))
        }
    }
}
