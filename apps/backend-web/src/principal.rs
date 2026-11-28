//! 認証済みの呼び出し元 (`Principal`)。
//!
//! `Principal` は `authenticate` / `authenticate_token` の成功でしか作れない (フィールドは非公開)。
//! サービス層 (`Service`) は `Principal` を要求するので、認証を通らずに SQL を実行する経路は無い。

use chrono::{DateTime, Duration, Utc};
use worker::{Request, RouteContext};

use crate::api_token::{hash_token, Scope, Scopes, TOKEN_PREFIX};
use crate::db::exec::SqlExec;
use crate::db::repo::Repo;
use crate::handlers::auth::{extract_session_token, extract_user_from_request};
use crate::utils::errors::error_status;

/// 最終利用時刻を更新する間隔
const TOUCH_INTERVAL_MINUTES: i64 = 10;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Principal {
    user_id: String,
    scopes: Scopes,
    /// API トークン経由なら Some(token id)
    token_id: Option<String>,
}

impl Principal {
    pub fn user_id(&self) -> &str {
        &self.user_id
    }

    pub fn scopes(&self) -> Scopes {
        self.scopes
    }

    /// ブラウザのセッションで認証された (トークンではない) か
    pub fn is_session(&self) -> bool {
        self.token_id.is_none()
    }

    pub fn has(&self, scope: Scope) -> bool {
        self.scopes.contains(scope)
    }

    #[cfg(test)]
    pub fn for_test(user_id: &str, scopes: Scopes) -> Self {
        Principal {
            user_id: user_id.to_string(),
            scopes,
            token_id: Some("test".to_string()),
        }
    }

    #[cfg(test)]
    pub fn for_test_session(user_id: &str) -> Self {
        Principal {
            user_id: user_id.to_string(),
            scopes: Scopes::all(),
            token_id: None,
        }
    }
}

/// 認証の失敗。`status` は 401 (資格情報なし / 不正) か 500 (内部エラー)。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthError {
    pub status: u16,
    pub message: String,
}

impl AuthError {
    fn unauthorized(message: &str) -> Self {
        AuthError {
            status: 401,
            message: message.to_string(),
        }
    }
}

/// 受け付ける資格情報の種類
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Accept {
    /// API トークンとセッションのどちらでもよい
    Any,
    /// API トークンだけ (MCP)
    TokenOnly,
    /// セッションだけ (トークン管理。漏れたトークンから別のトークンを作らせない)
    SessionOnly,
}

/// `Authorization: Bearer` を API トークンとして検証する。
/// 失効、期限切れ、未知のトークンは 401。
pub async fn authenticate_token<E: SqlExec>(
    repo: &Repo<E>,
    bearer: &str,
    now: DateTime<Utc>,
) -> Result<Principal, AuthError> {
    let invalid = || AuthError::unauthorized("Invalid API token");
    if !bearer.starts_with(TOKEN_PREFIX) {
        return Err(invalid());
    }
    let row = repo
        .find_api_token_by_hash(&hash_token(bearer))
        .await
        .map_err(|e| AuthError {
            status: 500,
            message: e.to_string(),
        })?
        .ok_or_else(invalid)?;
    if row.revoked_at.is_some() {
        return Err(AuthError::unauthorized("API token has been revoked"));
    }
    if let Some(expires_at) = &row.expires_at {
        let expired = DateTime::parse_from_rfc3339(expires_at)
            .map(|exp| exp.with_timezone(&Utc) <= now)
            .unwrap_or(true);
        if expired {
            return Err(AuthError::unauthorized("API token has expired"));
        }
    }
    // 最終利用時刻の更新は失敗しても認証には影響させない
    let _ = repo
        .touch_api_token(
            &row.id,
            &now.to_rfc3339(),
            &(now - Duration::minutes(TOUCH_INTERVAL_MINUTES)).to_rfc3339(),
        )
        .await;
    Ok(Principal {
        user_id: row.user_id,
        scopes: row.scopes,
        token_id: Some(row.id),
    })
}

/// リクエストを認証する。`bkc_` で始まる Bearer は API トークン、それ以外はセッション。
pub async fn authenticate<E: SqlExec>(
    req: &Request,
    ctx: &RouteContext<()>,
    repo: &Repo<E>,
    accept: Accept,
) -> Result<Principal, AuthError> {
    let bearer = extract_session_token(req)
        .ok_or_else(|| AuthError::unauthorized("Missing bearer token"))?;
    if bearer.starts_with(TOKEN_PREFIX) {
        if accept == Accept::SessionOnly {
            return Err(AuthError::unauthorized(
                "This endpoint requires a login session",
            ));
        }
        return authenticate_token(repo, &bearer, Utc::now()).await;
    }
    if accept == Accept::TokenOnly {
        return Err(AuthError::unauthorized("An API token is required"));
    }
    let user = extract_user_from_request(req, ctx).await.map_err(|e| {
        let (status, message) = error_status(&e);
        AuthError { status, message }
    })?;
    Ok(Principal {
        user_id: user.id,
        scopes: Scopes::all(),
        token_id: None,
    })
}
