//! 表紙画像。`PUT /api/books/:isbn/cover` で受け取って R2 (binding `COVERS`) に保存し、
//! `GET /covers/:key` で配信する。

use async_trait::async_trait;
use bookie_core::domain::{is_manual_id, Isbn};
use worker::{Bucket, Headers, HttpMetadata, Request, Response, Result, RouteContext};

use super::common::{authed, error_response, reply, service_error};
use crate::principal::Accept;
use crate::service::{is_valid_cover_key, CoverStore, Service, ServiceError};
use crate::tri;

pub(super) struct R2Store(pub Bucket);

pub(super) fn schedule(
    event: &worker::Context,
    bucket: Bucket,
    repo: crate::db::repo::Repo<crate::db::exec::D1Exec>,
    principal: crate::principal::Principal,
    books: Vec<bookie_core::domain::Book>,
) {
    event.wait_until(async move {
        let svc = Service::new(&repo, &principal);
        let store = R2Store(bucket);
        for book in books {
            svc.cache_cover(&super::books::WorkerHttpClient, &store, &book)
                .await;
        }
    });
}

pub(super) fn library_book(book: &crate::db::repo_v1::LibraryBook) -> bookie_core::domain::Book {
    bookie_core::domain::Book {
        isbn: book.isbn,
        title: book.title.clone(),
        series_title: book.series_title.clone(),
        authors: book.authors.clone(),
        publisher: book.publisher.clone(),
        year: book.year,
        page_count: book.page_count,
        image_url: book.image_url.clone(),
        ndc: book.ndc.clone(),
        created_at: None,
    }
}

#[async_trait(?Send)]
impl CoverStore for R2Store {
    async fn put(
        &self,
        key: &str,
        content_type: &str,
        bytes: Vec<u8>,
    ) -> std::result::Result<(), String> {
        self.0
            .put(key, bytes)
            .http_metadata(HttpMetadata {
                content_type: Some(content_type.to_string()),
                ..Default::default()
            })
            .execute()
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    async fn delete(&self, key: &str) -> std::result::Result<(), String> {
        self.0.delete(key).await.map_err(|e| e.to_string())
    }
}

/// パスの ISBN。ISBN-10/13 か、ISBN のない本の内部 ID。
fn parse_book_id(s: &str) -> Option<u64> {
    match s.parse::<u64>() {
        Ok(n) if is_manual_id(n) => Some(n),
        _ => Isbn::parse(s).ok().map(|i| i.value()),
    }
}

/// PUT /api/books/:isbn/cover - 画像本体 (jpeg / png / webp, 2 MB 以下) をそのまま送る
pub async fn put_cover(mut req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let Some(isbn) = ctx.param("isbn").and_then(|s| parse_book_id(s)) else {
        return Ok(error_response(400, "bad_request", "Invalid ISBN"));
    };
    // 本文を読む前に、宣言サイズで大きすぎるものを弾く
    let declared = req
        .headers()
        .get("Content-Length")?
        .and_then(|v| v.parse::<usize>().ok());
    if declared.is_some_and(|n| n > crate::service::MAX_COVER_BYTES) {
        return Ok(service_error(&ServiceError::PayloadTooLarge(
            "Image must be 2 MB or smaller".to_string(),
        )));
    }
    let bytes = match req.bytes().await {
        Ok(b) => b,
        Err(_) => {
            return Ok(error_response(
                400,
                "bad_request",
                "Could not read request body",
            ))
        }
    };
    let bucket = match ctx.env.bucket("COVERS") {
        Ok(b) => b,
        Err(e) => return Ok(service_error(&ServiceError::Internal(e.to_string()))),
    };
    reply(
        Service::new(&repo, &principal)
            .upload_cover(&R2Store(bucket), isbn, bytes)
            .await,
        200,
    )
}

/// GET /covers/:key - 認証なしで配信する (img タグから読むため)
pub async fn get_cover(_req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let key = ctx.param("key").map(String::as_str).unwrap_or_default();
    if !is_valid_cover_key(key) {
        return Ok(error_response(404, "not_found", "Not found"));
    }
    let object = ctx.env.bucket("COVERS")?.get(key).execute().await?;
    let Some(body) = object.as_ref().and_then(|o| o.body()) else {
        return Ok(error_response(404, "not_found", "Not found"));
    };
    let headers = Headers::new();
    if let Some(ct) = object.as_ref().and_then(|o| o.http_metadata().content_type) {
        headers.set("Content-Type", &ct)?;
    }
    // キーは登録ごとに一意で中身は変わらない
    headers.set("Cache-Control", "public, max-age=31536000, immutable")?;
    headers.set("X-Content-Type-Options", "nosniff")?;
    Ok(Response::from_bytes(body.bytes().await?)?.with_headers(headers))
}
