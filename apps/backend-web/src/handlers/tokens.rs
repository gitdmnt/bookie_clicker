//! API トークンの管理 (`/api/tokens`)。ブラウザのセッションだけが使える。
//! 漏れた API トークンから別のトークンを作られないようにするため。

use worker::{Request, Response, Result, RouteContext};

use super::common::{authed, error_response, read_json, reply, reply_empty};
use crate::principal::Accept;
use crate::service::{NewApiToken, Service};
use crate::tri;

/// GET /api/tokens - 失効していないトークンの一覧
pub async fn list_tokens(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::SessionOnly).await);
    reply(Service::new(&repo, &principal).list_tokens().await, 200)
}

/// POST /api/tokens - 発行。レスポンスの `token` (平文) はこの 1 度しか返さない。
pub async fn create_token(mut req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::SessionOnly).await);
    let body: NewApiToken = tri!(read_json(&mut req).await);
    let mut resp = reply(Service::new(&repo, &principal).issue_token(body).await, 201)?;
    resp.headers_mut().set("Cache-Control", "no-store")?;
    Ok(resp)
}

/// DELETE /api/tokens/:id - 失効
pub async fn revoke_token(req: Request, ctx: RouteContext<()>) -> Result<Response> {
    let (repo, principal) = tri!(authed(&req, &ctx, Accept::SessionOnly).await);
    let Some(id) = ctx.param("id") else {
        return Ok(error_response(400, "bad_request", "Missing token id"));
    };
    reply_empty(Service::new(&repo, &principal).revoke_token(id).await)
}
