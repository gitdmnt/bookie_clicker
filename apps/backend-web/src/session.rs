use chrono::{Duration, Utc};
use uuid::Uuid;
use worker::*;

use crate::models::{Session, User};

/// セッション管理
pub struct SessionManager;

impl SessionManager {
    pub async fn create_session_from_ctx(ctx: &RouteContext<()>, user_id: &str) -> Result<String> {
        let d1 = ctx.env.d1("DB")?;
        Self::create_session(&d1, user_id).await
    }

    pub async fn get_session_from_ctx(
        ctx: &RouteContext<()>,
        session_id: &str,
    ) -> Result<Option<Session>> {
        let d1 = ctx.env.d1("DB")?;
        Self::get_session(&d1, session_id).await
    }

    pub async fn delete_session_from_ctx(ctx: &RouteContext<()>, session_id: &str) -> Result<()> {
        let d1 = ctx.env.d1("DB")?;
        Self::delete_session(&d1, session_id).await
    }

    #[allow(dead_code)]
    pub async fn cleanup_expired_sessions_from_ctx(ctx: &RouteContext<()>) -> Result<()> {
        let d1 = ctx.env.d1("DB")?;
        Self::cleanup_expired_sessions(&d1).await
    }

    /// セッションを作成してD1に保存
    pub async fn create_session(d1: &worker::D1Database, user_id: &str) -> Result<String> {
        let session_id = Uuid::new_v4().to_string();
        let now = Utc::now();
        let expires_at = now + Duration::days(7); // 7日間有効

        // 期限切れセッションの掃除と作成を 1 batch で行う
        let cleanup = d1
            .prepare("DELETE FROM sessions WHERE expires_at < ?")
            .bind(&[now.to_rfc3339().into()])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;
        let insert = d1
            .prepare(
                "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
            )
            .bind(&[
                session_id.clone().into(),
                user_id.into(),
                expires_at.to_rfc3339().into(),
                now.to_rfc3339().into(),
            ])
            .map_err(|e| Error::RustError(format!("Failed to bind session: {:?}", e)))?;

        d1.batch(vec![cleanup, insert])
            .await
            .map_err(|e| Error::RustError(format!("Failed to create session: {:?}", e)))?;

        Ok(session_id)
    }

    /// セッションを取得
    pub async fn get_session(d1: &worker::D1Database, session_id: &str) -> Result<Option<Session>> {
        let stmt = d1
            .prepare("SELECT * FROM sessions WHERE id = ?")
            .bind(&[session_id.into()])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;

        let result = stmt
            .first::<serde_json::Value>(None)
            .await
            .map_err(|e| Error::RustError(format!("Failed to query session: {:?}", e)))?;

        match result {
            Some(row) => {
                let session = Session {
                    id: row
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    user_id: row
                        .get("user_id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    expires_at: row
                        .get("expires_at")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    created_at: row
                        .get("created_at")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                };
                Ok(Some(session))
            }
            None => Ok(None),
        }
    }

    /// セッションを削除
    pub async fn delete_session(d1: &worker::D1Database, session_id: &str) -> Result<()> {
        let stmt = d1
            .prepare("DELETE FROM sessions WHERE id = ?")
            .bind(&[session_id.into()])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;

        stmt.run()
            .await
            .map_err(|e| Error::RustError(format!("Failed to delete session: {:?}", e)))?;

        Ok(())
    }

    /// 期限切れセッションを削除（クリーンアップ）
    #[allow(dead_code)]
    pub async fn cleanup_expired_sessions(d1: &worker::D1Database) -> Result<()> {
        let now = Utc::now().to_rfc3339();

        let stmt = d1
            .prepare("DELETE FROM sessions WHERE expires_at < ?")
            .bind(&[now.into()])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;

        stmt.run()
            .await
            .map_err(|e| Error::RustError(format!("Failed to cleanup sessions: {:?}", e)))?;

        Ok(())
    }
}

/// ユーザー管理
pub struct UserManager;

impl UserManager {
    #[allow(dead_code)]
    pub async fn get_user_by_google_id_from_ctx(
        ctx: &RouteContext<()>,
        google_id: &str,
    ) -> Result<Option<User>> {
        let d1 = ctx.env.d1("DB")?;
        Self::get_user_by_google_id(&d1, google_id).await
    }

    pub async fn get_user_by_id_from_ctx(
        ctx: &RouteContext<()>,
        user_id: &str,
    ) -> Result<Option<User>> {
        let d1 = ctx.env.d1("DB")?;
        Self::get_user_by_id(&d1, user_id).await
    }

    pub async fn upsert_user_from_ctx(
        ctx: &RouteContext<()>,
        google_id: &str,
        email: &str,
        name: Option<&str>,
        picture_url: Option<&str>,
    ) -> Result<User> {
        let d1 = ctx.env.d1("DB")?;
        Self::upsert_user(&d1, google_id, email, name, picture_url).await
    }

    /// Google IDでユーザーを取得
    pub async fn get_user_by_google_id(
        d1: &worker::D1Database,
        google_id: &str,
    ) -> Result<Option<User>> {
        let stmt = d1
            .prepare("SELECT * FROM users WHERE google_id = ?")
            .bind(&[google_id.into()])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;

        let result = stmt
            .first::<serde_json::Value>(None)
            .await
            .map_err(|e| Error::RustError(format!("Failed to query user: {:?}", e)))?;

        match result {
            Some(row) => Ok(Some(Self::row_to_user(&row))),
            None => Ok(None),
        }
    }

    /// ユーザーIDでユーザーを取得
    pub async fn get_user_by_id(d1: &worker::D1Database, user_id: &str) -> Result<Option<User>> {
        let stmt = d1
            .prepare("SELECT * FROM users WHERE id = ?")
            .bind(&[user_id.into()])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;

        let result = stmt
            .first::<serde_json::Value>(None)
            .await
            .map_err(|e| Error::RustError(format!("Failed to query user: {:?}", e)))?;

        match result {
            Some(row) => Ok(Some(Self::row_to_user(&row))),
            None => Ok(None),
        }
    }

    /// ユーザーを作成または更新
    pub async fn upsert_user(
        d1: &worker::D1Database,
        google_id: &str,
        email: &str,
        name: Option<&str>,
        picture_url: Option<&str>,
    ) -> Result<User> {
        let now = Utc::now().to_rfc3339();

        // 1 文で作成または更新する (同時ログインで UNIQUE 違反にならない)
        let stmt = d1
            .prepare(
                "INSERT INTO users (id, google_id, email, name, picture_url, created_at, last_login_at) \
                 VALUES (?, ?, ?, ?, ?, ?, ?) \
                 ON CONFLICT(google_id) DO UPDATE SET email = excluded.email, name = excluded.name, \
                 picture_url = excluded.picture_url, last_login_at = excluded.last_login_at",
            )
            .bind(&[
                Uuid::new_v4().to_string().into(),
                google_id.into(),
                email.into(),
                name.unwrap_or("").into(),
                picture_url.unwrap_or("").into(),
                now.clone().into(),
                now.into(),
            ])
            .map_err(|e| Error::RustError(format!("Failed to bind: {:?}", e)))?;

        stmt.run()
            .await
            .map_err(|e| Error::RustError(format!("Failed to upsert user: {:?}", e)))?;

        Self::get_user_by_google_id(d1, google_id)
            .await?
            .ok_or_else(|| Error::RustError("User not found after upsert".to_string()))
    }

    fn row_to_user(row: &serde_json::Value) -> User {
        User {
            id: row
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            google_id: row
                .get("google_id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            email: row
                .get("email")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            name: row
                .get("name")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string()),
            picture_url: row
                .get("picture_url")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string()),
            created_at: row
                .get("created_at")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
            last_login_at: row
                .get("last_login_at")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        }
    }
}
