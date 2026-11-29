use async_trait::async_trait;
use bookie_core::domain::{Book, Isbn};
use bookie_core::ports::{Filter, FilterValue, HttpClient, QueryBuilder};
use chrono::Utc;
use worker::*;

use super::common::{authed, read_json, reply};
use crate::db::database_from_ctx;
use crate::middleware::require_auth;
use crate::principal::Accept;
use crate::service::{new_manual_id, SearchBooksArgs, Service};
use crate::tri;
use crate::utils::errors::{bad_request, handle_db_error};

/// URLクエリパラメータからISBNフィルタ付きのQueryBuilderを構築する純粋関数
fn build_isbn_filter(user_id: String, query_pairs: Vec<(String, String)>) -> QueryBuilder {
    let mut query = QueryBuilder::new().filter(Filter::Eq(
        "user_id".to_string(),
        FilterValue::String(user_id),
    ));

    for (key, value) in query_pairs {
        if key == "isbn" {
            if let Ok(isbn) = Isbn::parse(&value) {
                query = query.filter(Filter::Eq(
                    "isbn".to_string(),
                    FilterValue::U64(isbn.value()),
                ));
            }
        }
    }

    query
}

/// DELETE 用: ISBN を必須としてフィルタを構築する純粋関数。
/// ISBN が無い / 不正な場合は Err (条件省略による全件削除を防ぐ)。
fn build_delete_filter(
    user_id: String,
    query_pairs: Vec<(String, String)>,
) -> std::result::Result<QueryBuilder, String> {
    let query = build_isbn_filter(user_id, query_pairs);
    let has_isbn = query
        .filters
        .iter()
        .any(|f| matches!(f, Filter::Eq(field, _) if field == "isbn"));
    if has_isbn {
        Ok(query)
    } else {
        Err("Missing or invalid isbn parameter".to_string())
    }
}

/// POST /api/books - 書籍を追加
pub async fn add_book(
    mut req: Request,
    ctx: RouteContext<()>,
    event: &Context,
) -> Result<Response> {
    let user = require_auth(&req, &ctx).await?;

    let mut book: Book = req.json().await?;

    // ISBN のない本 (手入力): isbn が 0 ならサーバーで内部 ID を振る
    if book.isbn == 0 {
        if book.title.trim().is_empty() {
            return Err(bad_request("Title is required"));
        }
        book.isbn = new_manual_id();
        book.created_at = Some(Utc::now().to_rfc3339());
    }

    let db = database_from_ctx(&ctx)?;
    db.add_book_with_user(book.clone(), &user.id)
        .await
        .map_err(handle_db_error)?;
    if let (Ok((repo, principal)), Ok(bucket)) = (
        authed(&req, &ctx, Accept::Any).await,
        ctx.env.bucket("COVERS"),
    ) {
        super::covers::schedule(event, bucket, repo, principal, vec![book.clone()]);
    }

    Response::from_json(&book)
}

/// GET /api/books?isbn=123 - 書籍を検索
pub async fn select_books(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let user = require_auth(&req, &ctx).await?;

    let url = req.url()?;
    let query_pairs: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    let query = build_isbn_filter(user.id, query_pairs);

    let db = database_from_ctx(&ctx)?;
    let books = db.find_books(query).await.map_err(handle_db_error)?;

    Response::from_json(&books)
}

/// DELETE /api/books?isbn=123 - 書籍を削除
pub async fn delete_books(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let user = require_auth(&req, &ctx).await?;

    let url = req.url()?;
    let query_pairs: Vec<(String, String)> = url
        .query_pairs()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    let query = build_delete_filter(user.id, query_pairs).map_err(bad_request)?;

    let db = database_from_ctx(&ctx)?;
    db.delete_books(query).await.map_err(handle_db_error)?;

    Response::empty()
}

/// POST /api/books/search - 自前の書誌マスタと NDL で書籍検索 (`{isbn}` と `{q}` のどちらでも可)
pub async fn search_books(
    mut req: Request,
    ctx: RouteContext<()>,
    event: &Context,
) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let args: SearchBooksArgs = tri!(read_json(&mut req).await);
    let result = Service::new(&repo, &principal)
        .search_books(&WorkerHttpClient, args)
        .await;
    if let (Ok(books), Ok(bucket)) = (&result, ctx.env.bucket("COVERS")) {
        super::covers::schedule(event, bucket, repo, principal, books.clone());
    }
    reply(result, 200)
}

// ============================================================
// NDL API Adapters (Worker)
// ============================================================

pub(crate) struct WorkerHttpClient;
#[cfg(not(target_arch = "wasm32"))]
#[async_trait]
impl HttpClient for WorkerHttpClient {
    async fn get_text(&self, _url: &str) -> Result<String, String> {
        Err("WorkerHttpClient is only available on wasm32".to_string())
    }
}

#[cfg(target_arch = "wasm32")]
#[async_trait(?Send)]
impl HttpClient for WorkerHttpClient {
    async fn get_text(&self, url: &str) -> Result<String, String> {
        let mut init = RequestInit::new();
        init.method = Method::Get;
        if url.starts_with("https://www.amazon.co.jp/") {
            init.headers.set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36").map_err(|e| e.to_string())?;
            init.headers
                .set("Accept-Language", "ja")
                .map_err(|e| e.to_string())?;
        }

        let req = Request::new_with_init(url, &init).map_err(|e| e.to_string())?;
        let request = async move {
            let mut resp = Fetch::Request(req)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if !(200..300).contains(&resp.status_code()) {
                return Err(format!("HTTP request failed: {}", resp.status_code()));
            }
            resp.text().await.map_err(|e| e.to_string())
        };
        if url.contains("ndlsearch.ndl.go.jp/api/") {
            use futures::future::{select, Either};
            match select(
                Box::pin(request),
                Box::pin(Delay::from(std::time::Duration::from_secs(3))),
            )
            .await
            {
                Either::Left((response, _)) => response,
                Either::Right(_) => Err("NDL request timed out".to_string()),
            }
        } else {
            request.await
        }
    }
    async fn get_bytes(&self, url: &str) -> std::result::Result<Vec<u8>, String> {
        let mut current = Url::parse(url).map_err(|e| e.to_string())?;
        let mut redirects = 0;
        let mut resp = loop {
            if !crate::service::allowed_url(current.as_str()) {
                return Err("untrusted image host".into());
            }
            let mut init = RequestInit::new();
            init.redirect = RequestRedirect::Manual;
            let response = Fetch::Request(
                Request::new_with_init(current.as_str(), &init).map_err(|e| e.to_string())?,
            )
            .send()
            .await
            .map_err(|e| e.to_string())?;
            if !(300..400).contains(&response.status_code()) {
                break response;
            }
            redirects += 1;
            if redirects > 5 {
                return Err("too many redirects".into());
            }
            let location = response
                .headers()
                .get("location")
                .map_err(|e| e.to_string())?
                .ok_or("missing redirect location")?;
            current = current.join(&location).map_err(|e| e.to_string())?;
        };
        if !(200..300).contains(&resp.status_code()) {
            return Err(format!("HTTP {}", resp.status_code()));
        }
        if resp
            .headers()
            .get("content-length")
            .ok()
            .flatten()
            .and_then(|s| s.parse::<usize>().ok())
            .is_some_and(|n| n > crate::service::MAX_COVER_BYTES)
        {
            return Err("image too large".into());
        }
        use futures::TryStreamExt;
        let mut stream = resp.stream().map_err(|e| e.to_string())?;
        let mut bytes = Vec::new();
        while let Some(chunk) = stream.try_next().await.map_err(|e| e.to_string())? {
            if chunk.len() > crate::service::MAX_COVER_BYTES.saturating_sub(bytes.len()) {
                return Err("image too large".into());
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ========================================
    // build_isbn_filter のユニットテスト
    // ========================================

    #[test]
    fn isbn_filter_no_params() {
        let query = build_isbn_filter("user1".to_string(), vec![]);
        assert_eq!(query.filters.len(), 1);
        assert_eq!(
            query.filters[0],
            Filter::Eq(
                "user_id".to_string(),
                FilterValue::String("user1".to_string())
            )
        );
    }

    #[test]
    fn isbn_filter_with_valid_isbn13() {
        let pairs = vec![("isbn".to_string(), "9784003101018".to_string())];
        let query = build_isbn_filter("user1".to_string(), pairs);
        assert_eq!(query.filters.len(), 2);
        // 最初のフィルタは user_id
        assert_eq!(
            query.filters[0],
            Filter::Eq(
                "user_id".to_string(),
                FilterValue::String("user1".to_string())
            )
        );
        // 2つ目のフィルタは isbn
        if let Filter::Eq(field, FilterValue::U64(_)) = &query.filters[1] {
            assert_eq!(field, "isbn");
        } else {
            panic!("Expected isbn filter with U64 value");
        }
    }

    #[test]
    fn isbn_filter_with_invalid_isbn() {
        let pairs = vec![("isbn".to_string(), "invalid".to_string())];
        let query = build_isbn_filter("user1".to_string(), pairs);
        // 無効なISBNは無視されるので user_id フィルタのみ
        assert_eq!(query.filters.len(), 1);
    }

    #[test]
    fn isbn_filter_ignores_non_isbn_params() {
        let pairs = vec![
            ("page".to_string(), "1".to_string()),
            ("limit".to_string(), "10".to_string()),
        ];
        let query = build_isbn_filter("user1".to_string(), pairs);
        assert_eq!(query.filters.len(), 1);
    }

    #[test]
    fn delete_filter_requires_valid_isbn() {
        assert!(build_delete_filter("u".to_string(), vec![]).is_err());
        let bad = vec![("isbn".to_string(), "invalid".to_string())];
        assert!(build_delete_filter("u".to_string(), bad).is_err());
        let ok = vec![("isbn".to_string(), "9784003101018".to_string())];
        assert_eq!(
            build_delete_filter("u".to_string(), ok)
                .unwrap()
                .filters
                .len(),
            2
        );
    }

    #[test]
    fn isbn_filter_multiple_isbn_params() {
        // 複数ISBNが指定された場合、全て追加される
        let pairs = vec![
            ("isbn".to_string(), "9784003101018".to_string()),
            ("isbn".to_string(), "9780000000002".to_string()),
        ];
        let query = build_isbn_filter("user1".to_string(), pairs);
        // user_id + 有効なISBN分のフィルタ
        assert!(query.filters.len() >= 2);
    }
}
