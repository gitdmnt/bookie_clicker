//! REST v1 (`/api/v1/*`)。HTTP の読み書きだけを行い、処理はすべて `Service` に任せる。
//! API トークン (スコープ付き) とセッションのどちらでも認証できる。

use serde::Deserialize;
use worker::{Request, Response, Result, RouteContext};

use super::books::WorkerHttpClient;
use super::common::{
    authed, read_json, read_query, reply, reply_empty, service_error, text_response,
};
use crate::principal::Accept;
use crate::service::{
    ExportFormat, ListBooksArgs, ListLogsArgs, NewBook, NewLap, NewReadingLog, ReadingLogPatch,
    SearchBooksArgs, Service, ServiceError,
};
use crate::tri;

fn param<'a>(ctx: &'a RouteContext<()>, name: &str) -> std::result::Result<&'a str, Response> {
    ctx.param(name)
        .map(String::as_str)
        .ok_or_else(|| super::common::error_response(400, "bad_request", "Missing path parameter"))
}

/// GET /api/v1/me - トークンの持ち主とスコープ (接続確認用)
pub async fn me(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (_repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    Response::from_json(&serde_json::json!({
        "userId": principal.user_id(),
        "scopes": principal.scopes(),
        "auth": if principal.is_session() { "session" } else { "token" },
    }))
}

/// GET /api/v1/books?q=&limit=&offset=
pub async fn list_books(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let args: ListBooksArgs = tri!(read_query(&req));
    reply(Service::new(&repo, &principal).list_books(args).await, 200)
}

/// POST /api/v1/books
pub async fn add_book(
    mut req: Request,
    ctx: RouteContext<()>,
    event: &worker::Context,
) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let body: NewBook = tri!(read_json(&mut req).await);
    let result = Service::new(&repo, &principal)
        .add_book(&WorkerHttpClient, body)
        .await;
    if let (Ok(book), Ok(bucket)) = (&result, ctx.env.bucket("COVERS")) {
        super::covers::schedule(
            event,
            bucket,
            repo,
            principal,
            vec![super::covers::library_book(book)],
        );
    }
    reply(result, 201)
}

/// GET /api/v1/books/search?isbn=&q=
pub async fn search_books(
    req: Request,
    ctx: RouteContext<()>,
    event: &worker::Context,
) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let args: SearchBooksArgs = tri!(read_query(&req));
    let result = Service::new(&repo, &principal)
        .search_books(&WorkerHttpClient, args)
        .await;
    if let (Ok(books), Ok(bucket)) = (&result, ctx.env.bucket("COVERS")) {
        super::covers::schedule(event, bucket, repo, principal, books.clone());
    }
    reply(result, 200)
}

/// GET /api/v1/reading-logs?isbn=&limit=&offset=
pub async fn list_reading_logs(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let args: ListLogsArgs = tri!(read_query(&req));
    let svc = Service::new(&repo, &principal);
    reply(svc.list_reading_logs(args).await, 200)
}

/// POST /api/v1/reading-logs
pub async fn create_reading_log(mut req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let body: NewReadingLog = tri!(read_json(&mut req).await);
    let svc = Service::new(&repo, &principal);
    reply(svc.create_reading_log(body).await, 201)
}

/// GET /api/v1/reading-logs/:id
pub async fn get_reading_log(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let id = tri!(param(&ctx, "id"));
    reply(
        Service::new(&repo, &principal).get_reading_log(id).await,
        200,
    )
}

/// PATCH /api/v1/reading-logs/:id
pub async fn update_reading_log(mut req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let id = tri!(param(&ctx, "id"));
    let patch: ReadingLogPatch = tri!(read_json(&mut req).await);
    let svc = Service::new(&repo, &principal);
    reply(svc.update_reading_log(id, patch).await, 200)
}

/// DELETE /api/v1/reading-logs/:id
pub async fn delete_reading_log(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let id = tri!(param(&ctx, "id"));
    reply_empty(Service::new(&repo, &principal).delete_reading_log(id).await)
}

/// GET /api/v1/reading-logs/:id/laps
pub async fn list_laps(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let id = tri!(param(&ctx, "id"));
    reply(Service::new(&repo, &principal).list_laps(id).await, 200)
}

/// POST /api/v1/reading-logs/:id/laps  body: {"laps": [...]}
pub async fn add_laps(mut req: Request, ctx: RouteContext<()>) -> Result<Response> {
    #[derive(Deserialize)]
    struct Body {
        laps: Vec<NewLap>,
    }
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let id = tri!(param(&ctx, "id"));
    let body: Body = tri!(read_json(&mut req).await);
    reply(
        Service::new(&repo, &principal)
            .add_laps(id, body.laps)
            .await,
        201,
    )
}

/// DELETE /api/v1/laps/:id
pub async fn delete_lap(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let id = tri!(param(&ctx, "id"));
    reply_empty(Service::new(&repo, &principal).delete_lap(id).await)
}

/// GET /api/v1/stats
pub async fn stats(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    reply(Service::new(&repo, &principal).get_stats().await, 200)
}

/// GET /api/v1/export?format=json|csv
pub async fn export(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    #[derive(Deserialize)]
    struct Query {
        format: Option<String>,
    }
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::Any).await);
    let query: Query = tri!(read_query(&req));
    let format = match query.format.as_deref() {
        None => ExportFormat::Json,
        Some(f) => match ExportFormat::parse(f) {
            Some(format) => format,
            None => {
                return Ok(service_error(&ServiceError::BadRequest(
                    "format must be json or csv".to_string(),
                )))
            }
        },
    };
    let data = match Service::new(&repo, &principal).export().await {
        Ok(d) => d,
        Err(e) => return Ok(service_error(&e)),
    };
    match data.render(format) {
        Ok(body) => text_response(body, format.content_type(), Some(format.file_name())),
        Err(e) => Ok(service_error(&ServiceError::Internal(e.to_string()))),
    }
}
