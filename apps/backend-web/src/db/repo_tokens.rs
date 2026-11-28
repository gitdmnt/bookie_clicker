//! API トークンの永続化。平文は渡されない (ハッシュだけを扱う)。

use bookie_core::ports::DbError;
use serde_json::Value;

use super::exec::{SqlExec, Stmt};
use super::repo::Repo;
use crate::api_token::{ApiToken, Scopes, MAX_TOKENS_PER_USER};
use crate::p;

/// 認証に必要な、トークン行の情報
#[derive(Debug, Clone, PartialEq)]
pub struct TokenAuthRow {
    pub id: String,
    pub user_id: String,
    pub scopes: Scopes,
    pub expires_at: Option<String>,
    pub revoked_at: Option<String>,
}

const TOKEN_COLUMNS: &str = "id, name, token_prefix, scopes, created_at, expires_at, last_used_at";

fn str_field(row: &Value, key: &str) -> Option<String> {
    row.get(key).and_then(|v| v.as_str()).map(String::from)
}

fn parse_api_token(row: &Value) -> Option<ApiToken> {
    Some(ApiToken {
        id: str_field(row, "id")?,
        name: str_field(row, "name")?,
        prefix: str_field(row, "token_prefix")?,
        scopes: Scopes::from_csv(&str_field(row, "scopes")?),
        created_at: str_field(row, "created_at")?,
        expires_at: str_field(row, "expires_at"),
        last_used_at: str_field(row, "last_used_at"),
    })
}

fn parse_auth_row(row: &Value) -> Option<TokenAuthRow> {
    Some(TokenAuthRow {
        id: str_field(row, "id")?,
        user_id: str_field(row, "user_id")?,
        scopes: Scopes::from_csv(&str_field(row, "scopes")?),
        expires_at: str_field(row, "expires_at"),
        revoked_at: str_field(row, "revoked_at"),
    })
}

impl<E: SqlExec> Repo<E> {
    /// トークンを保存する。有効なトークンが上限に達していれば `None`。
    #[allow(clippy::too_many_arguments)]
    pub async fn create_api_token(
        &self,
        user_id: &str,
        name: &str,
        scopes: Scopes,
        hash: &str,
        prefix: &str,
        expires_at: Option<&str>,
        now: &str,
    ) -> Result<Option<ApiToken>, DbError> {
        let id = ulid::Ulid::new().to_string();
        let changes = self
            .exec
            .batch(vec![Stmt::new(
                "INSERT INTO api_tokens (id, user_id, name, token_hash, token_prefix, scopes, created_at, expires_at) \
                 SELECT ?, ?, ?, ?, ?, ?, ?, ? \
                 WHERE (SELECT COUNT(*) FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL) < ?",
                p![
                    &id,
                    user_id,
                    name,
                    hash,
                    prefix,
                    scopes.to_csv(),
                    now,
                    expires_at,
                    user_id,
                    MAX_TOKENS_PER_USER,
                ],
            )])
            .await?;
        if changes.first().copied().unwrap_or(0) == 0 {
            return Ok(None);
        }
        Ok(Some(ApiToken {
            id,
            name: name.to_string(),
            prefix: prefix.to_string(),
            scopes,
            created_at: now.to_string(),
            expires_at: expires_at.map(String::from),
            last_used_at: None,
        }))
    }

    /// 失効していないトークンを新しい順に返す。
    pub async fn list_api_tokens(&self, user_id: &str) -> Result<Vec<ApiToken>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                format!(
                    "SELECT {} FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC, id DESC",
                    TOKEN_COLUMNS
                ),
                p![user_id],
            ))
            .await?;
        Ok(rows.iter().filter_map(parse_api_token).collect())
    }

    /// 自分のトークンを失効させる。対象が無い / 他人のものなら false。
    pub async fn revoke_api_token(
        &self,
        user_id: &str,
        id: &str,
        now: &str,
    ) -> Result<bool, DbError> {
        let changes = self
            .exec
            .batch(vec![Stmt::new(
                "UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
                p![now, id, user_id],
            )])
            .await?;
        Ok(changes.first().copied().unwrap_or(0) > 0)
    }

    /// ハッシュからトークンを引く (失効、期限の判定は呼び出し側)。
    pub async fn find_api_token_by_hash(
        &self,
        hash: &str,
    ) -> Result<Option<TokenAuthRow>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                "SELECT id, user_id, scopes, expires_at, revoked_at FROM api_tokens WHERE token_hash = ?",
                p![hash],
            ))
            .await?;
        Ok(rows.first().and_then(parse_auth_row))
    }

    /// 最終利用時刻を更新する。書き込みを減らすため、前回から `older_than` より新しければ何もしない。
    pub async fn touch_api_token(
        &self,
        id: &str,
        now: &str,
        older_than: &str,
    ) -> Result<(), DbError> {
        self.exec
            .batch(vec![Stmt::new(
                "UPDATE api_tokens SET last_used_at = ? WHERE id = ? AND (last_used_at IS NULL OR last_used_at < ?)",
                p![now, id, older_than],
            )])
            .await
            .map(|_| ())
    }
}
