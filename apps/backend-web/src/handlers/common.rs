//! v1 / トークン管理 / MCP ハンドラ共通の補助。
//! エラーは JSON `{"error": {"code": ..., "message": ...}}` で返す。

use serde::de::DeserializeOwned;
use serde::Serialize;
use worker::{Headers, Request, Response, RouteContext};

use crate::db::exec::D1Exec;
use crate::db::repo::Repo;
use crate::principal::{authenticate, Accept, AuthError, Principal};
use crate::service::{ServiceError, ServiceResult};

/// エラーレスポンスを作る。作れなければ素のレスポンスにする。
pub fn error_response(status: u16, code: &str, message: &str) -> Response {
    let body = serde_json::json!({"error": {"code": code, "message": message}});
    Response::from_json(&body)
        .map(|r| r.with_status(status))
        .unwrap_or_else(|_| Response::empty().unwrap().with_status(status))
}

/// 内部エラーの詳細はログにだけ出す (クライアントには返さない)
fn log_internal(detail: &str) {
    #[cfg(target_arch = "wasm32")]
    worker::console_error!("internal error: {}", detail);
    #[cfg(not(target_arch = "wasm32"))]
    eprintln!("internal error: {}", detail);
}

pub fn service_error(e: &ServiceError) -> Response {
    if let ServiceError::Internal(detail) = e {
        log_internal(detail);
    }
    error_response(e.status(), e.code(), &e.message())
}

pub fn auth_error(e: AuthError) -> Response {
    if e.status == 401 {
        let mut resp = error_response(401, "unauthorized", &e.message);
        let _ = resp
            .headers_mut()
            .set("WWW-Authenticate", "Bearer realm=\"bookie-clicker\"");
        return resp;
    }
    log_internal(&e.message);
    error_response(e.status, "internal_error", "Internal error")
}

/// 認証して、リポジトリと呼び出し元を返す。失敗は返すべきレスポンスを `Err` に入れる。
pub async fn authed(
    req: &Request,
    ctx: &RouteContext<()>,
    accept: Accept,
) -> Result<(Repo<D1Exec>, Principal), Response> {
    let d1 = ctx.env.d1("DB").map_err(|e| {
        log_internal(&e.to_string());
        error_response(500, "internal_error", "Internal error")
    })?;
    let repo = Repo::new(D1Exec::new(d1));
    let principal = authenticate(req, ctx, &repo, accept)
        .await
        .map_err(auth_error)?;
    Ok((repo, principal))
}

/// JSON ボディを読む
pub async fn read_json<T: DeserializeOwned>(req: &mut Request) -> Result<T, Response> {
    let text = req
        .text()
        .await
        .map_err(|_| error_response(400, "bad_request", "Could not read request body"))?;
    serde_json::from_str(&text)
        .map_err(|e| error_response(400, "bad_request", &format!("Invalid JSON body: {}", e)))
}

/// クエリ文字列を型に読む
pub fn read_query<T: DeserializeOwned>(req: &Request) -> Result<T, Response> {
    let query = req
        .url()
        .map_err(|_| error_response(400, "bad_request", "Invalid URL"))?
        .query()
        .unwrap_or("")
        .to_string();
    serde_urlencoded::from_str(&query)
        .map_err(|e| error_response(400, "bad_request", &format!("Invalid query: {}", e)))
}

/// サービスの結果を JSON レスポンスにする。`status` は成功時のステータス。
pub fn reply<T: Serialize>(result: ServiceResult<T>, status: u16) -> worker::Result<Response> {
    match result {
        Ok(v) => Ok(Response::from_json(&v)?.with_status(status)),
        Err(e) => Ok(service_error(&e)),
    }
}

/// 本文なしの成功 (204)
pub fn reply_empty(result: ServiceResult<()>) -> worker::Result<Response> {
    match result {
        Ok(()) => Ok(Response::empty()?.with_status(204)),
        Err(e) => Ok(service_error(&e)),
    }
}

pub fn text_response(
    body: String,
    content_type: &str,
    file_name: Option<&str>,
) -> worker::Result<Response> {
    let headers = Headers::new();
    headers.set("Content-Type", content_type)?;
    headers.set("Cache-Control", "no-store")?;
    if let Some(name) = file_name {
        headers.set(
            "Content-Disposition",
            &format!("attachment; filename=\"{}\"", name),
        )?;
    }
    Ok(Response::ok(body)?.with_headers(headers))
}

/// `Result<_, Response>` から値を取り出し、失敗なら `Ok(Response)` で早期リターンする
#[macro_export]
macro_rules! tri {
    ($e:expr) => {
        match $e {
            Ok(v) => v,
            Err(resp) => return Ok(resp),
        }
    };
}
