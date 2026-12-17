//! 問い合わせフォームから届いた問い合わせの永続化。

use bookie_core::ports::DbError;
use serde::Serialize;
use serde_json::Value;

use super::exec::{SqlExec, Stmt};
use super::repo::Repo;
use crate::p;

/// 管理画面の一覧に出す問い合わせ。`user_email` は送ったときにログインしていた利用者のメールアドレス
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactMessage {
    pub id: String,
    pub email: String,
    pub body: String,
    pub user_email: Option<String>,
    pub created_at: String,
}

fn str_field(row: &Value, key: &str) -> Option<String> {
    row.get(key).and_then(|v| v.as_str()).map(String::from)
}

impl<E: SqlExec> Repo<E> {
    pub async fn create_contact_message(
        &self,
        email: &str,
        body: &str,
        user_id: Option<&str>,
        now: &str,
    ) -> Result<String, DbError> {
        let id = ulid::Ulid::new().to_string();
        self.exec
            .batch(vec![Stmt::new(
                "INSERT INTO contact_messages (id, email, body, user_id, created_at) VALUES (?, ?, ?, ?, ?)",
                p![&id, email, body, user_id, now],
            )])
            .await?;
        Ok(id)
    }

    /// 新しい順にすべて返す
    pub async fn admin_list_contact_messages(&self) -> Result<Vec<ContactMessage>, DbError> {
        let rows = self
            .exec
            .query(Stmt::new(
                "SELECT c.id, c.email, c.body, u.email AS user_email, c.created_at \
                 FROM contact_messages c LEFT JOIN users u ON u.id = c.user_id \
                 ORDER BY c.created_at DESC, c.id DESC",
                p![],
            ))
            .await?;
        Ok(rows
            .iter()
            .filter_map(|row| {
                Some(ContactMessage {
                    id: str_field(row, "id")?,
                    email: str_field(row, "email")?,
                    body: str_field(row, "body")?,
                    user_email: str_field(row, "user_email"),
                    created_at: str_field(row, "created_at")?,
                })
            })
            .collect())
    }
}
