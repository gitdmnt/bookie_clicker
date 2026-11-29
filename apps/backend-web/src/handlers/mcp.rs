//! MCP の HTTP 入口 (`POST /mcp`)。認証、Origin 検証、JSON の読み書きだけを行い、
//! JSON-RPC の処理は `crate::mcp` に任せる。

use worker::{Request, Response, Result, RouteContext};

use super::books::WorkerHttpClient;
use super::common::{authed, error_response};
use crate::mcp;
use crate::principal::Accept;
use crate::service::Service;
use crate::tri;

/// POST /mcp
pub async fn post(
    mut req: Request,
    ctx: RouteContext<()>,
    event: &worker::Context,
) -> Result<Response> {
    let origin = req.headers().get("Origin").ok().flatten();
    let host = req
        .url()
        .ok()
        .and_then(|u| {
            u.host_str()
                .map(|h| u.port().map_or(h.to_string(), |p| format!("{}:{}", h, p)))
        })
        .unwrap_or_default();
    if !mcp::origin_allowed(origin.as_deref(), &host) {
        return Ok(error_response(
            403,
            "forbidden_origin",
            "Origin not allowed",
        ));
    }
    let version = req.headers().get("MCP-Protocol-Version").ok().flatten();
    if !mcp::protocol_header_ok(version.as_deref()) {
        return Ok(error_response(
            400,
            "unsupported_protocol_version",
            &format!(
                "Unsupported MCP-Protocol-Version. Supported: {}",
                mcp::SUPPORTED_VERSIONS.join(", ")
            ),
        ));
    }

    let (repo, principal) = tri!(authed(&req, &ctx, Accept::TokenOnly).await);

    let text = req.text().await.unwrap_or_default();
    let Ok(msg) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Ok(Response::from_json(&mcp::parse_error())?.with_status(400));
    };

    let tool = msg
        .pointer("/params/name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_owned();
    let svc = Service::new(&repo, &principal);
    let result = mcp::handle_message(&svc, &WorkerHttpClient, msg).await;
    if let Some(body) = &result {
        if body.pointer("/result/isError").and_then(|v| v.as_bool()) == Some(false) {
            let text = body
                .pointer("/result/content/0/text")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let books = match tool.as_str() {
                "search_books" => {
                    serde_json::from_str::<Vec<bookie_core::domain::Book>>(text).unwrap_or_default()
                }
                "add_book" => serde_json::from_str::<crate::db::repo_v1::LibraryBook>(text)
                    .ok()
                    .map(|b| vec![super::covers::library_book(&b)])
                    .unwrap_or_default(),
                _ => vec![],
            };
            if !books.is_empty() {
                if let Ok(bucket) = ctx.env.bucket("COVERS") {
                    super::covers::schedule(event, bucket, repo, principal, books);
                }
            }
        }
    }
    match result {
        Some(body) => Response::from_json(&body),
        None => Ok(Response::empty()?.with_status(202)),
    }
}

/// GET /mcp など。サーバ起点の SSE ストリームは提供しない (仕様上 405 でよい)。
pub async fn method_not_allowed(_req: Request, _ctx: RouteContext<()>) -> Result<Response> {
    let mut resp = error_response(405, "method_not_allowed", "Use POST");
    resp.headers_mut().set("Allow", "POST")?;
    Ok(resp)
}
