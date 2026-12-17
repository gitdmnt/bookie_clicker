//! 問い合わせフォーム (/contact) の受け付けと、管理画面の一覧。
//! 受け付けた問い合わせは D1 に保存し、運営者の個人のメールアドレスへ転送する。
//! 転送先は secret `CONTACT_FORWARD_TO` からだけ読み、応答とログには出さない。

use async_trait::async_trait;
use serde::Deserialize;
use worker::{
    js_sys, wasm_bindgen::JsValue, wasm_bindgen_futures::JsFuture, Request, Response, RouteContext,
};

use super::{
    admin::admin,
    auth::extract_user_from_request,
    common::{error_response, read_json},
};
use crate::db::{
    exec::{D1Exec, SqlExec},
    repo::Repo,
};
use crate::tri;
use bookie_core::ports::DbError;

#[derive(Deserialize)]
struct NewContact {
    email: String,
    body: String,
}

impl NewContact {
    /// 前後の空白を落とした返信先と内容。どちらかが空、または返信先に @ がなければ `Err`
    fn validate(&self) -> Result<(&str, &str), &'static str> {
        let email = self.email.trim();
        let body = self.body.trim();
        if email.is_empty() || !email.contains('@') {
            return Err("Invalid email");
        }
        if body.is_empty() {
            return Err("Body is empty");
        }
        Ok((email, body))
    }
}

/// 転送するメール。宛先と送信元は送る側 (`Mailer` の実装) が持つ
#[derive(Debug, Clone, PartialEq)]
pub struct Mail {
    pub subject: String,
    pub text: String,
    pub reply_to: String,
}

/// メールの送り手 (本番は send_email バインディング、テストはメモリ)。
/// `Err` の文字列はログに出すので、宛先を含めない
#[async_trait(?Send)]
pub trait Mailer {
    async fn send(&self, mail: &Mail) -> Result<(), String>;
}

fn log_error(message: &str) {
    #[cfg(target_arch = "wasm32")]
    worker::console_error!("{}", message);
    #[cfg(not(target_arch = "wasm32"))]
    eprintln!("{}", message);
}

fn forward_mail(email: &str, body: &str, sender: Option<&str>, now: &str) -> Mail {
    // 読む人に合わせて日本時間で書く
    let jst = chrono::FixedOffset::east_opt(9 * 3600).unwrap();
    let now = chrono::DateTime::parse_from_rfc3339(now)
        .map(|t| {
            t.with_timezone(&jst)
                .format("%Y-%m-%d %H:%M:%S (JST)")
                .to_string()
        })
        .unwrap_or_else(|_| now.to_string());
    Mail {
        subject: "[Bookie Clicker] 問い合わせ".into(),
        text: format!(
            "日時: {}\n返信先: {}\n送り主: {}\n\n{}\n",
            now,
            email,
            sender.unwrap_or("未ログイン"),
            body
        ),
        reply_to: email.into(),
    }
}

/// 保存してから転送する。保存できれば、転送に失敗しても `Ok` (失敗はログにだけ出す)
async fn submit<E: SqlExec, M: Mailer>(
    repo: &Repo<E>,
    mailer: Option<&M>,
    email: &str,
    body: &str,
    sender: Option<(&str, &str)>,
    now: &str,
) -> Result<String, DbError> {
    let id = repo
        .create_contact_message(email, body, sender.map(|(id, _)| id), now)
        .await?;
    match mailer {
        Some(mailer) => {
            let mail = forward_mail(email, body, sender.map(|(_, e)| e), now);
            if let Err(e) = mailer.send(&mail).await {
                log_error(&format!("contact {}: forwarding failed: {}", id, e));
            }
        }
        None => log_error(&format!("contact {}: forwarding is not configured", id)),
    }
    Ok(id)
}

/// send_email バインディングで送る。構造化した `send({from, to, subject, text, replyTo})` を JS で呼ぶ
struct EmailBinding {
    binding: JsValue,
    from: String,
    to: String,
}

impl EmailBinding {
    /// バインディング `CONTACT_EMAIL`、送信元 `CONTACT_FROM`、転送先 secret `CONTACT_FORWARD_TO` が揃えば `Some`
    fn from_ctx(ctx: &RouteContext<()>) -> Option<Self> {
        let binding = js_sys::Reflect::get(&ctx.env, &JsValue::from_str("CONTACT_EMAIL")).ok()?;
        if binding.is_undefined() {
            return None;
        }
        let from = ctx.env.var("CONTACT_FROM").ok()?.to_string();
        let to = ctx.env.secret("CONTACT_FORWARD_TO").ok()?.to_string();
        (!from.is_empty() && !to.is_empty()).then_some(Self { binding, from, to })
    }

    /// JS の例外から code と message を取り、転送先を伏せる
    fn describe(&self, err: &JsValue) -> String {
        let field = |key: &str| {
            js_sys::Reflect::get(err, &JsValue::from_str(key))
                .ok()
                .and_then(|v| v.as_string())
                .unwrap_or_default()
        };
        format!("{} {}", field("code"), field("message")).replace(&self.to, "[forward address]")
    }
}

#[async_trait(?Send)]
impl Mailer for EmailBinding {
    async fn send(&self, mail: &Mail) -> Result<(), String> {
        let message = serde_json::json!({
            "from": self.from,
            "to": self.to,
            "subject": mail.subject,
            "text": mail.text,
            "replyTo": mail.reply_to,
        });
        let message = js_sys::JSON::parse(&message.to_string()).map_err(|e| self.describe(&e))?;
        // send は RPC のスタブで、Function.prototype.call を持たない。Reflect.apply で直接呼ぶ
        let send: js_sys::Function =
            js_sys::Reflect::get(&self.binding, &JsValue::from_str("send"))
                .map_err(|e| self.describe(&e))?
                .into();
        let promise: js_sys::Promise =
            js_sys::Reflect::apply(&send, &self.binding, &js_sys::Array::of1(&message))
                .map_err(|e| self.describe(&e))?
                .into();
        JsFuture::from(promise)
            .await
            .map(|_| ())
            .map_err(|e| self.describe(&e))
    }
}

/// POST /api/contact - ログインしていなくても送れる。ログイン中なら送り主の利用者を記録する
pub async fn create(mut req: Request, ctx: RouteContext<()>) -> worker::Result<Response> {
    let user = extract_user_from_request(&req, &ctx).await.ok();
    let contact: NewContact = tri!(read_json(&mut req).await);
    let (email, body) = match contact.validate() {
        Ok(v) => v,
        Err(message) => return Ok(error_response(400, "bad_request", message)),
    };
    let repo = Repo::new(D1Exec::new(ctx.env.d1("DB")?));
    let mailer = EmailBinding::from_ctx(&ctx);
    let now = chrono::Utc::now().to_rfc3339();
    let sender = user.as_ref().map(|u| (u.id.as_str(), u.email.as_str()));
    match submit(&repo, mailer.as_ref(), email, body, sender, &now).await {
        Ok(id) => Ok(Response::from_json(&serde_json::json!({"id": id}))?.with_status(201)),
        Err(_) => Ok(error_response(500, "internal_error", "Internal error")),
    }
}

/// GET /api/admin/contacts - 新しい順の一覧 (管理者だけ)
pub async fn list(req: Request, ctx: RouteContext<()>) -> worker::Result<Response> {
    let repo = tri!(admin(&req, &ctx).await);
    match repo.admin_list_contact_messages().await {
        Ok(messages) => Response::from_json(&messages),
        Err(_) => Ok(error_response(500, "internal_error", "Internal error")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_support::SqliteExec;
    use futures::executor::block_on;
    use std::cell::RefCell;

    fn contact(email: &str, body: &str) -> NewContact {
        NewContact {
            email: email.into(),
            body: body.into(),
        }
    }

    #[test]
    fn validation() {
        assert_eq!(
            contact(" a@example.com ", " 消して\n").validate(),
            Ok(("a@example.com", "消して"))
        );
        assert!(contact("", "x").validate().is_err());
        assert!(contact("example.com", "x").validate().is_err());
        assert!(contact("a@example.com", " \n").validate().is_err());
    }

    #[derive(Default)]
    struct FakeMailer {
        sent: RefCell<Vec<Mail>>,
        fail: bool,
    }
    #[async_trait(?Send)]
    impl Mailer for FakeMailer {
        async fn send(&self, mail: &Mail) -> Result<(), String> {
            self.sent.borrow_mut().push(mail.clone());
            if self.fail {
                Err("E_DELIVERY_FAILED".into())
            } else {
                Ok(())
            }
        }
    }

    fn repo() -> Repo<SqliteExec> {
        let exec = SqliteExec::new();
        exec.conn
            .borrow()
            .execute(
                "INSERT INTO users (id, google_id, email, created_at, last_login_at) VALUES ('alice', 'g', 'alice@example.com', 'now', 'now')",
                [],
            )
            .unwrap();
        Repo::new(exec)
    }

    const NOW: &str = "2026-12-17T00:00:00+00:00";

    #[test]
    fn saves_then_forwards_with_sender() {
        let repo = repo();
        let mailer = FakeMailer::default();
        block_on(async {
            submit(
                &repo,
                Some(&mailer),
                "reply@example.com",
                "記録を消してください",
                Some(("alice", "alice@example.com")),
                NOW,
            )
            .await
            .unwrap();
            let saved = repo.admin_list_contact_messages().await.unwrap();
            assert_eq!(saved.len(), 1);
            assert_eq!(saved[0].user_email.as_deref(), Some("alice@example.com"));
        });
        let sent = mailer.sent.borrow();
        assert_eq!(sent.len(), 1);
        assert_eq!(sent[0].reply_to, "reply@example.com");
        for part in [
            "2026-12-17 09:00:00 (JST)",
            "reply@example.com",
            "alice@example.com",
            "記録を消してください",
        ] {
            assert!(sent[0].text.contains(part), "{}", part);
        }
    }

    #[test]
    fn forwarding_failure_or_missing_config_still_accepts() {
        let repo = repo();
        let failing = FakeMailer {
            fail: true,
            ..Default::default()
        };
        block_on(async {
            submit(&repo, Some(&failing), "a@example.com", "x", None, NOW)
                .await
                .unwrap();
            submit::<_, FakeMailer>(&repo, None, "b@example.com", "y", None, NOW)
                .await
                .unwrap();
            assert_eq!(repo.admin_list_contact_messages().await.unwrap().len(), 2);
        });
        assert_eq!(failing.sent.borrow().len(), 1);
        assert!(failing.sent.borrow()[0].text.contains("未ログイン"));
    }

    #[test]
    fn nothing_is_forwarded_when_saving_fails() {
        let repo = repo();
        repo.exec_for_test()
            .conn
            .borrow()
            .execute_batch("DROP TABLE contact_messages")
            .unwrap();
        let mailer = FakeMailer::default();
        assert!(block_on(submit(
            &repo,
            Some(&mailer),
            "a@example.com",
            "x",
            None,
            NOW
        ))
        .is_err());
        assert!(mailer.sent.borrow().is_empty());
    }
}
