//! サービス層と API トークン認証のテスト。D1 と同じ SQL を SQLite 上で実行する。

use std::sync::atomic::{AtomicUsize, Ordering};

use async_trait::async_trait;
use bookie_core::domain::ReadingLog;
use bookie_core::ports::HttpClient;
use chrono::Utc;
use futures::executor::block_on;
use serde_json::{json, Value};

use super::*;
use crate::api_token::{hash_token, Scope, Scopes};
use crate::db::test_support::SqliteExec;
use crate::principal::{authenticate_token, Principal};

pub const ISBN_A: u64 = 9784003101018;
pub const ISBN_B: u64 = 9784873119038;

// ---------------- fixtures ----------------

pub fn setup() -> Repo<SqliteExec> {
    let exec = SqliteExec::new();
    {
        let c = exec.conn.borrow();
        for u in ["alice", "bob"] {
            c.execute(
                "INSERT INTO users (id, google_id, email, created_at, last_login_at) VALUES (?1, ?1, ?1 || '@x', 'now', 'now')",
                [u],
            )
            .unwrap();
        }
    }
    Repo::new(exec)
}

pub fn scopes(names: &[&str]) -> Scopes {
    Scopes::parse_list(names).unwrap()
}

pub fn token_user(user: &str, names: &[&str]) -> Principal {
    Principal::for_test(user, scopes(names))
}

/// NDL の代わりに固定の XML を返す。呼ばれた回数を数える。
pub struct MockHttp {
    pub calls: AtomicUsize,
    pub fail: bool,
    script: Option<std::sync::Mutex<Script>>,
}

#[derive(Default)]
struct Script {
    text: std::collections::HashMap<String, Result<String, String>>,
    bytes: std::collections::HashMap<String, Result<Vec<u8>, String>>,
    seen: Vec<String>,
}

pub const NDL_XML: &str = r#"
<searchRetrieveResponse><records><record><recordData><rdf:RDF><dcndl:BibResource>
<dc:title><rdf:Description><rdf:value>NDL タイトル</rdf:value></rdf:Description></dc:title>
<dcterms:creator><rdf:Description><foaf:Agent><foaf:name>山田, 太郎</foaf:name></foaf:Agent></rdf:Description></dcterms:creator>
<dcterms:publisher><foaf:Agent><foaf:name>出版社名</foaf:name></foaf:Agent></dcterms:publisher>
<dcterms:issued>2001</dcterms:issued>
<dcterms:extent>203p ; 26cm</dcterms:extent>
<dcterms:identifier rdf:datatype="http://ndl.go.jp/dcndl/terms/ISBN">4003101014</dcterms:identifier>
<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc10/913.6"/>
</dcndl:BibResource></rdf:RDF></recordData></record></records></searchRetrieveResponse>
"#;

pub const ISDN: u64 = 2784702901978;
/// 実際の isdn.jp のレスポンス (サンプル ISDN)
pub const ISDN_XML: &str =
    include_str!("../../../../packages/core/src/application/fixtures/isdn_2784702901978.xml");

impl MockHttp {
    pub fn ok() -> Self {
        MockHttp {
            calls: AtomicUsize::new(0),
            fail: false,
            script: None,
        }
    }
    pub fn failing() -> Self {
        MockHttp {
            calls: AtomicUsize::new(0),
            fail: true,
            script: None,
        }
    }
    pub fn calls(&self) -> usize {
        self.calls.load(Ordering::SeqCst)
    }
    fn scripted(script: Script) -> Self {
        Self {
            calls: AtomicUsize::new(0),
            fail: false,
            script: Some(std::sync::Mutex::new(script)),
        }
    }
}

#[async_trait]
impl HttpClient for MockHttp {
    async fn get_text(&self, url: &str) -> Result<String, String> {
        if let Some(script) = &self.script {
            let mut script = script.lock().unwrap();
            script.seen.push(url.to_string());
            return script
                .text
                .iter()
                .find(|(key, _)| url.contains(key.as_str()))
                .map(|(_, value)| value.clone())
                .unwrap_or_else(|| Err("not found".into()));
        }
        if url.contains("/thumbnail/") {
            return Ok(String::new());
        }
        self.calls.fetch_add(1, Ordering::SeqCst);
        if url.starts_with("https://isdn.jp/xml/") {
            return if self.fail {
                Err("boom".to_string())
            } else {
                Ok(ISDN_XML.to_string())
            };
        }
        if self.fail {
            Err("boom".to_string())
        } else {
            Ok(NDL_XML.to_string())
        }
    }
    async fn get_bytes(&self, url: &str) -> Result<Vec<u8>, String> {
        let Some(script) = &self.script else {
            return Err("not found".into());
        };
        let mut script = script.lock().unwrap();
        script.seen.push(url.to_string());
        script
            .bytes
            .iter()
            .find(|(key, _)| url.contains(key.as_str()))
            .map(|(_, value)| value.clone())
            .unwrap_or_else(|| Err("not found".into()))
    }
}

pub fn new_book(isbn: u64, title: &str) -> NewBook {
    serde_json::from_value(json!({"isbn": isbn, "title": title, "authors": ["著者, A"], "publisher": "出版社", "year": 2020, "pageCount": 300}))
        .unwrap()
}

pub fn new_log(isbn: u64) -> NewReadingLog {
    serde_json::from_value(json!({
        "isbn": isbn,
        "createdAt": "2026-03-01T10:00:00+09:00",
        "sessionDurationSec": 1200,
        "page": [1, 30],
        "rating": 4,
        "laps": [{"elapsedMs": 60000, "note": "メモ, \"引用\"\n改行", "refPage": 10, "createdAt": "2026-03-01T10:01:00+09:00"}]
    }))
    .unwrap()
}

// ---------------- tokens ----------------

fn issue(repo: &Repo<SqliteExec>, user: &str, names: &[&str]) -> IssuedToken {
    let session = Principal::for_test_session(user);
    block_on(Service::new(repo, &session).issue_token(NewApiToken {
        name: "test".to_string(),
        scopes: scopes(names),
        expires_in_days: None,
    }))
    .unwrap()
}

fn auth(repo: &Repo<SqliteExec>, bearer: &str) -> Result<Principal, u16> {
    block_on(authenticate_token(repo, bearer, Utc::now())).map_err(|e| e.status)
}

#[test]
fn issued_token_authenticates_and_only_hash_is_stored() {
    let repo = setup();
    let t = issue(&repo, "alice", &["read", "write"]);
    assert!(t.token.starts_with("bkc_"));

    let p = auth(&repo, &t.token).unwrap();
    assert_eq!(p.user_id(), "alice");
    assert!(p.has(Scope::Read) && p.has(Scope::Write) && !p.has(Scope::Export));
    assert!(!p.is_session());

    // 平文はどの列にも残らない。ハッシュだけがある。
    let c = repo.exec_for_test().conn.borrow();
    let (hash, prefix): (String, String) = c
        .query_row("SELECT token_hash, token_prefix FROM api_tokens", [], |r| {
            Ok((r.get(0)?, r.get(1)?))
        })
        .unwrap();
    assert_eq!(hash, hash_token(&t.token));
    assert!(t.token.starts_with(&prefix) && prefix.len() < t.token.len());
    let dump: Vec<String> = c
        .prepare("SELECT id || name || token_hash || token_prefix || scopes || created_at FROM api_tokens")
        .unwrap()
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert!(dump.iter().all(|row| !row.contains(&t.token)));
    // 発行レスポンスのメタ情報にも平文は 1 か所 (token) だけ
    let json = serde_json::to_value(&t).unwrap();
    assert_eq!(json["token"], t.token);
    assert_eq!(json["scopes"], json!(["read", "write"]));
    assert_eq!(json["prefix"], prefix);
}

#[test]
fn revoked_unknown_and_malformed_tokens_are_401() {
    let repo = setup();
    let t = issue(&repo, "alice", &["read"]);
    assert!(auth(&repo, &t.token).is_ok());

    let session = Principal::for_test_session("alice");
    block_on(Service::new(&repo, &session).revoke_token(&t.meta.id)).unwrap();
    assert_eq!(auth(&repo, &t.token), Err(401));

    assert_eq!(auth(&repo, "bkc_deadbeef"), Err(401));
    // 接頭辞が違えば DB を引かずに拒否する (セッショントークンをここで受けない)
    assert_eq!(auth(&repo, "0b9c6a1e-session-like-uuid"), Err(401));
    assert_eq!(auth(&repo, ""), Err(401));
}

#[test]
fn expired_token_is_401() {
    let repo = setup();
    let session = Principal::for_test_session("alice");
    let t = block_on(Service::new(&repo, &session).issue_token(NewApiToken {
        name: "short".to_string(),
        scopes: scopes(&["read"]),
        expires_in_days: Some(1),
    }))
    .unwrap();
    assert!(auth(&repo, &t.token).is_ok());
    // 期限を過去にする
    repo.exec_for_test()
        .conn
        .borrow()
        .execute(
            "UPDATE api_tokens SET expires_at = '2020-01-01T00:00:00+00:00'",
            [],
        )
        .unwrap();
    assert_eq!(auth(&repo, &t.token), Err(401));
}

#[test]
fn last_used_is_recorded_without_rewriting_every_request() {
    let repo = setup();
    let t = issue(&repo, "alice", &["read"]);
    auth(&repo, &t.token).unwrap();
    let get = |repo: &Repo<SqliteExec>| -> String {
        repo.exec_for_test()
            .conn
            .borrow()
            .query_row("SELECT last_used_at FROM api_tokens", [], |r| r.get(0))
            .unwrap()
    };
    let first = get(&repo);
    auth(&repo, &t.token).unwrap();
    assert_eq!(get(&repo), first, "10 分以内は更新しない");
}

#[test]
fn api_tokens_cannot_manage_tokens() {
    let repo = setup();
    let t = issue(&repo, "alice", &["read", "write", "export"]);
    let p = auth(&repo, &t.token).unwrap();
    let svc = Service::new(&repo, &p);
    assert_eq!(
        block_on(svc.list_tokens()).unwrap_err(),
        ServiceError::SessionRequired
    );
    assert_eq!(
        block_on(svc.issue_token(NewApiToken {
            name: "x".into(),
            scopes: scopes(&["read"]),
            expires_in_days: None
        }))
        .unwrap_err(),
        ServiceError::SessionRequired
    );
    assert_eq!(
        block_on(svc.revoke_token(&t.meta.id)).unwrap_err(),
        ServiceError::SessionRequired
    );
    assert_eq!(ServiceError::SessionRequired.status(), 403);
    // 失敗しても元のトークンは有効なまま
    assert!(auth(&repo, &t.token).is_ok());
}

#[test]
fn token_list_and_revoke_are_per_user() {
    let repo = setup();
    let a = issue(&repo, "alice", &["read"]);
    let b = issue(&repo, "bob", &["read"]);
    let alice = Principal::for_test_session("alice");
    let svc = Service::new(&repo, &alice);

    let list = block_on(svc.list_tokens()).unwrap().items;
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].id, a.meta.id);

    // 他人のトークンは失効できず、そのトークンは使えたまま
    assert!(matches!(
        block_on(svc.revoke_token(&b.meta.id)),
        Err(ServiceError::NotFound(_))
    ));
    assert!(auth(&repo, &b.token).is_ok());

    // 失効したものは一覧から消える。二重失効は 404。
    block_on(svc.revoke_token(&a.meta.id)).unwrap();
    assert!(block_on(svc.list_tokens()).unwrap().items.is_empty());
    assert!(matches!(
        block_on(svc.revoke_token(&a.meta.id)),
        Err(ServiceError::NotFound(_))
    ));
}

#[test]
fn issue_token_validates_input_and_limits_count() {
    let repo = setup();
    let s = Principal::for_test_session("alice");
    let svc = Service::new(&repo, &s);
    let mk = |name: &str, days: Option<u32>| NewApiToken {
        name: name.to_string(),
        scopes: scopes(&["read"]),
        expires_in_days: days,
    };
    assert!(matches!(
        block_on(svc.issue_token(mk("  ", None))),
        Err(ServiceError::BadRequest(_))
    ));
    assert!(matches!(
        block_on(svc.issue_token(mk(&"a".repeat(65), None))),
        Err(ServiceError::BadRequest(_))
    ));
    assert!(matches!(
        block_on(svc.issue_token(mk("ok", Some(0)))),
        Err(ServiceError::BadRequest(_))
    ));
    // スコープなし / 未知のスコープは JSON の段階で弾かれる
    assert!(serde_json::from_value::<NewApiToken>(json!({"name": "x", "scopes": []})).is_err());
    assert!(
        serde_json::from_value::<NewApiToken>(json!({"name": "x", "scopes": ["admin"]})).is_err()
    );

    let with_expiry = block_on(svc.issue_token(mk("exp", Some(30)))).unwrap();
    assert!(with_expiry.meta.expires_at.is_some());

    for i in 0..(crate::api_token::MAX_TOKENS_PER_USER - 1) {
        block_on(svc.issue_token(mk(&format!("t{}", i), None))).unwrap();
    }
    assert!(matches!(
        block_on(svc.issue_token(mk("over", None))),
        Err(ServiceError::Conflict(_))
    ));
    // 別のユーザーには影響しない
    issue(&repo, "bob", &["read"]);
}

// ---------------- scopes ----------------

#[test]
fn missing_scope_is_forbidden_for_every_operation() {
    let repo = setup();
    let http = MockHttp::ok();
    let full = token_user("alice", &["read", "write", "export"]);
    let full_svc = Service::new(&repo, &full);
    block_on(full_svc.add_book(&http, new_book(ISBN_A, "A"))).unwrap();
    let log = block_on(full_svc.create_reading_log(new_log(ISBN_A))).unwrap();
    let log_id = log.id.clone().unwrap();

    let read_only = token_user("alice", &["read"]);
    let ro = Service::new(&repo, &read_only);
    let forbidden = |e: ServiceError, scope: Scope| assert_eq!(e, ServiceError::Forbidden(scope));
    forbidden(
        block_on(ro.add_book(&http, new_book(ISBN_B, "B"))).unwrap_err(),
        Scope::Write,
    );
    forbidden(
        block_on(ro.create_reading_log(new_log(ISBN_A))).unwrap_err(),
        Scope::Write,
    );
    forbidden(
        block_on(ro.update_reading_log(&log_id, ReadingLogPatch::default())).unwrap_err(),
        Scope::Write,
    );
    forbidden(
        block_on(ro.delete_reading_log(&log_id)).unwrap_err(),
        Scope::Write,
    );
    forbidden(
        block_on(ro.add_laps(&log_id, vec![])).unwrap_err(),
        Scope::Write,
    );
    forbidden(block_on(ro.delete_lap("x")).unwrap_err(), Scope::Write);
    forbidden(block_on(ro.export()).unwrap_err(), Scope::Export);
    assert!(block_on(ro.list_books(Default::default())).is_ok());
    assert!(block_on(ro.get_stats()).is_ok());

    let write_only = token_user("alice", &["write"]);
    let wo = Service::new(&repo, &write_only);
    forbidden(
        block_on(wo.list_books(Default::default())).unwrap_err(),
        Scope::Read,
    );
    forbidden(
        block_on(wo.list_reading_logs(Default::default())).unwrap_err(),
        Scope::Read,
    );
    forbidden(
        block_on(wo.get_reading_log(&log_id)).unwrap_err(),
        Scope::Read,
    );
    forbidden(block_on(wo.list_laps(&log_id)).unwrap_err(), Scope::Read);
    forbidden(block_on(wo.get_stats()).unwrap_err(), Scope::Read);
    forbidden(
        block_on(wo.search_books(
            &http,
            SearchBooksArgs {
                isbn: Some(IsbnArg(ISBN_A)),
                q: None,
            },
        ))
        .unwrap_err(),
        Scope::Read,
    );
    assert!(block_on(wo.create_reading_log(new_log(ISBN_A))).is_ok());

    let export_only = token_user("alice", &["export"]);
    let eo = Service::new(&repo, &export_only);
    assert!(block_on(eo.export()).is_ok());
    forbidden(
        block_on(eo.list_books(Default::default())).unwrap_err(),
        Scope::Read,
    );
    assert_eq!(ServiceError::Forbidden(Scope::Write).status(), 403);
}

// ---------------- isolation ----------------

#[test]
fn users_cannot_touch_each_others_data() {
    let repo = setup();
    let http = MockHttp::ok();
    let alice = token_user("alice", &["read", "write", "export"]);
    let bob = token_user("bob", &["read", "write", "export"]);
    let a = Service::new(&repo, &alice);
    let b = Service::new(&repo, &bob);

    block_on(a.add_book(&http, new_book(ISBN_A, "Alice の本"))).unwrap();
    let log = block_on(a.create_reading_log(new_log(ISBN_A))).unwrap();
    let log_id = log.id.unwrap();
    let lap_id = block_on(a.list_laps(&log_id)).unwrap().items[0]
        .id
        .clone()
        .unwrap();

    // 一覧、統計、エクスポートに他人のデータが出ない
    assert!(block_on(b.list_books(Default::default()))
        .unwrap()
        .items
        .is_empty());
    assert!(block_on(b.list_reading_logs(Default::default()))
        .unwrap()
        .items
        .is_empty());
    assert_eq!(block_on(b.get_stats()).unwrap().sessions, 0);
    let export = block_on(b.export()).unwrap();
    assert!(export.books.is_empty() && export.reading_logs.is_empty() && export.laps.is_empty());

    // 個別の取得、更新、削除はすべて 404 で、データは変わらない
    let nf = |e: ServiceError| assert!(matches!(e, ServiceError::NotFound(_)), "{:?}", e);
    nf(block_on(b.get_reading_log(&log_id)).unwrap_err());
    nf(block_on(b.update_reading_log(
        &log_id,
        ReadingLogPatch {
            rating: Some(Some(1)),
            ..Default::default()
        },
    ))
    .unwrap_err());
    nf(block_on(b.delete_reading_log(&log_id)).unwrap_err());
    nf(block_on(b.list_laps(&log_id)).unwrap_err());
    nf(block_on(b.add_laps(
        &log_id,
        vec![serde_json::from_value(json!({"elapsedMs": 1})).unwrap()],
    ))
    .unwrap_err());
    nf(block_on(b.delete_lap(&lap_id)).unwrap_err());
    // 自分の本棚に無い本のログは作れない (他人が持っていても)
    nf(block_on(b.create_reading_log(new_log(ISBN_A))).unwrap_err());

    let after = block_on(a.get_reading_log(&log_id)).unwrap();
    assert_eq!(after.rating, Some(4));
    assert_eq!(block_on(a.list_laps(&log_id)).unwrap().items.len(), 1);

    // 書誌マスタは共有だが、所持は別。同じ本を bob が追加しても alice の所持は変わらない
    block_on(b.add_book(&http, new_book(ISBN_A, "Alice の本"))).unwrap();
    assert_eq!(
        block_on(a.list_books(Default::default()))
            .unwrap()
            .items
            .len(),
        1
    );
    assert_eq!(
        block_on(b.list_books(Default::default()))
            .unwrap()
            .items
            .len(),
        1
    );
    assert!(block_on(b.list_reading_logs(Default::default()))
        .unwrap()
        .items
        .is_empty());
}

// ---------------- books ----------------

#[test]
fn add_book_resolves_metadata_master_first_then_ndl() {
    let repo = setup();
    let http = MockHttp::ok();
    let alice = token_user("alice", &["read", "write"]);
    let bob = token_user("bob", &["read", "write"]);

    let added = block_on(Service::new(&repo, &alice).add_book(
        &http,
        serde_json::from_value(json!({"isbn": "978-4-00-310101-8"})).unwrap(),
    ))
    .unwrap();
    assert_eq!(added.isbn, ISBN_A);
    assert_eq!(added.title, "NDL タイトル");
    assert_eq!(http.calls(), 3);

    // 2 人目は書誌マスタから補うので NDL を呼ばない
    let added = block_on(Service::new(&repo, &bob).add_book(
        &http,
        serde_json::from_value(json!({"isbn": ISBN_A})).unwrap(),
    ))
    .unwrap();
    assert_eq!(added.title, "NDL タイトル");
    assert_eq!(http.calls(), 3);

    // 同じ本の再追加は 409
    let again = block_on(Service::new(&repo, &alice).add_book(&http, new_book(ISBN_A, "x")));
    assert!(matches!(again, Err(ServiceError::Conflict(_))));
}

#[test]
fn add_book_without_isbn_gets_internal_id_and_works_like_any_book() {
    let repo = setup();
    let http = MockHttp::ok();
    let alice = token_user("alice", &["read", "write"]);
    let bob = token_user("bob", &["read", "write"]);
    let svc = Service::new(&repo, &alice);

    let a = block_on(
        svc.add_book(
            &http,
            serde_json::from_value(
                json!({"title": "同人誌", "authors": ["サークル"], "pageCount": 40}),
            )
            .unwrap(),
        ),
    )
    .unwrap();
    assert!(bookie_core::domain::is_manual_id(a.isbn));
    assert_eq!(a.title, "同人誌");
    assert_eq!(http.calls(), 0);

    // 同じタイトルでも別の本として登録できる (内部 ID が違う)
    let b = block_on(svc.add_book(
        &http,
        serde_json::from_value(json!({"title": "同人誌"})).unwrap(),
    ))
    .unwrap();
    assert_ne!(a.isbn, b.isbn);

    // 本棚に出て、読書記録も付けられる
    let page = block_on(svc.list_books(Default::default())).unwrap();
    assert_eq!(page.items.len(), 2);
    block_on(svc.create_reading_log(new_log(a.isbn))).unwrap();
    let logs = block_on(
        svc.list_reading_logs(serde_json::from_value(json!({"isbn": a.isbn.to_string()})).unwrap()),
    )
    .unwrap();
    assert_eq!(logs.items.len(), 1);

    // 他のユーザーの本棚には出ない
    let other = block_on(Service::new(&repo, &bob).list_books(Default::default())).unwrap();
    assert!(other.items.is_empty());

    // isbn も title も無いのは 400
    let err =
        block_on(svc.add_book(&http, serde_json::from_value(json!({})).unwrap())).unwrap_err();
    assert_eq!(err.status(), 400);
}

#[test]
fn add_book_errors() {
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &alice);
    let failing = MockHttp::failing();
    let err = block_on(svc.add_book(
        &failing,
        serde_json::from_value(json!({"isbn": ISBN_B})).unwrap(),
    ))
    .unwrap_err();
    assert!(matches!(err, ServiceError::NotFound(_)));
    assert_eq!(err.status(), 404);
    // ISBN の検証は JSON を読む段階で行う
    assert!(serde_json::from_value::<NewBook>(json!({"isbn": "123"})).is_err());
    assert!(serde_json::from_value::<NewBook>(json!({"isbn": 9784003101019u64})).is_err());
    assert!(serde_json::from_value::<NewBook>(json!({"isbn": 9784003101018u64})).is_ok());
    assert!(serde_json::from_value::<NewBook>(json!({"isbn": "4003101014"})).is_ok());
}

#[test]
fn search_books_caches_into_master_without_adding_to_library() {
    let repo = setup();
    let http = MockHttp::ok();
    let alice = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &alice);
    let found = block_on(svc.search_books(
        &http,
        SearchBooksArgs {
            isbn: Some(IsbnArg(ISBN_A)),
            q: None,
        },
    ))
    .unwrap();
    assert_eq!(found[0].title, "NDL タイトル");
    assert!(block_on(svc.list_books(Default::default()))
        .unwrap()
        .items
        .is_empty());
    assert!(block_on(repo.find_master_book(ISBN_A)).unwrap().is_some());
}

#[test]
fn list_books_paginates_and_searches_literally() {
    let repo = setup();
    let http = MockHttp::ok();
    let alice = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &alice);
    for (isbn, title) in [(ISBN_A, "100% Rust"), (ISBN_B, "Plain_book")] {
        block_on(svc.add_book(&http, new_book(isbn, title))).unwrap();
    }
    let all = block_on(svc.list_books(ListBooksArgs::default())).unwrap();
    assert_eq!(
        (all.items.len(), all.limit, all.offset),
        (2, DEFAULT_LIMIT, 0)
    );

    let page = block_on(svc.list_books(ListBooksArgs {
        limit: Some(1),
        offset: Some(1),
        q: None,
    }))
    .unwrap();
    assert_eq!(page.items.len(), 1);
    assert_ne!(page.items[0].isbn, all.items[0].isbn);

    let q = |s: &str| ListBooksArgs {
        q: Some(s.to_string()),
        ..Default::default()
    };
    // % と _ はワイルドカードではなく文字として扱う
    assert_eq!(block_on(svc.list_books(q("%"))).unwrap().items.len(), 1);
    assert_eq!(
        block_on(svc.list_books(q("n_b"))).unwrap().items[0].isbn,
        ISBN_B
    );
    assert_eq!(
        block_on(svc.list_books(q("rust"))).unwrap().items[0].isbn,
        ISBN_A
    );
    assert_eq!(block_on(svc.list_books(q("著者"))).unwrap().items.len(), 2);
    assert!(block_on(svc.list_books(q("nothing")))
        .unwrap()
        .items
        .is_empty());
    // limit は 1..=200 に丸める
    assert_eq!(
        block_on(svc.list_books(ListBooksArgs {
            limit: Some(0),
            ..Default::default()
        }))
        .unwrap()
        .limit,
        1
    );
    assert_eq!(
        block_on(svc.list_books(ListBooksArgs {
            limit: Some(9999),
            ..Default::default()
        }))
        .unwrap()
        .limit,
        MAX_LIMIT
    );
}

// ---------------- reading logs ----------------

#[test]
fn reading_log_lifecycle() {
    let repo = setup();
    let http = MockHttp::ok();
    let p = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &p);
    block_on(svc.add_book(&http, new_book(ISBN_A, "A"))).unwrap();

    // 作成。時刻は +00:00 形式にそろえ、オフセットは保つ
    let log = block_on(svc.create_reading_log(new_log(ISBN_A))).unwrap();
    let id = log.id.clone().unwrap();
    assert_eq!(log.created_at, "2026-03-01T10:00:00+09:00");
    let z: NewReadingLog = serde_json::from_value(json!({"isbn": ISBN_A, "createdAt": "2026-03-01T01:00:00Z", "sessionDurationSec": 5, "page": [1, 2]})).unwrap();
    assert_eq!(
        block_on(svc.create_reading_log(z)).unwrap().created_at,
        "2026-03-01T01:00:00+00:00"
    );
    let now_default: NewReadingLog =
        serde_json::from_value(json!({"isbn": ISBN_A, "sessionDurationSec": 5, "page": [1, 2]}))
            .unwrap();
    assert!(chrono::DateTime::parse_from_rfc3339(
        &block_on(svc.create_reading_log(now_default))
            .unwrap()
            .created_at
    )
    .is_ok());

    let fetched = block_on(svc.get_reading_log(&id)).unwrap();
    assert_eq!(fetched, log);
    let laps = block_on(svc.list_laps(&id)).unwrap().items;
    assert_eq!(laps.len(), 1);
    assert_eq!(laps[0].note.as_deref(), Some("メモ, \"引用\"\n改行"));
    assert_eq!(laps[0].ref_page, Some(10));

    // 一覧は新しい順。isbn で絞れる
    let listed = block_on(svc.list_reading_logs(ListLogsArgs::default())).unwrap();
    assert_eq!(listed.items.len(), 3);
    assert!(listed.items[0].created_at >= listed.items[1].created_at);
    let by_isbn = block_on(svc.list_reading_logs(ListLogsArgs {
        isbn: Some(IsbnArg(ISBN_B)),
        ..Default::default()
    }))
    .unwrap();
    assert!(by_isbn.items.is_empty());

    // 部分更新: 渡した項目だけ変わり、rating: null で消える
    let patch: ReadingLogPatch =
        serde_json::from_value(json!({"sessionDurationSec": 99, "rating": null})).unwrap();
    let updated = block_on(svc.update_reading_log(&id, patch)).unwrap();
    assert_eq!(updated.session_duration_sec, 99);
    assert_eq!(updated.rating, None);
    assert_eq!(updated.page, [1, 30]);
    assert_eq!(block_on(svc.get_reading_log(&id)).unwrap(), updated);
    let patch: ReadingLogPatch = serde_json::from_value(json!({"page": [5, 50]})).unwrap();
    let updated = block_on(svc.update_reading_log(&id, patch)).unwrap();
    assert_eq!((updated.page, updated.session_duration_sec), ([5, 50], 99));

    // ラップの追加と個別削除
    let added = block_on(svc.add_laps(
        &id,
        vec![serde_json::from_value(json!({"elapsedMs": 5, "note": "n"})).unwrap()],
    ))
    .unwrap()
    .items;
    assert_eq!(block_on(svc.list_laps(&id)).unwrap().items.len(), 2);
    block_on(svc.delete_lap(added[0].id.as_ref().unwrap())).unwrap();
    assert!(matches!(
        block_on(svc.delete_lap(added[0].id.as_ref().unwrap())),
        Err(ServiceError::NotFound(_))
    ));

    // 削除するとラップも消える
    block_on(svc.delete_reading_log(&id)).unwrap();
    assert!(matches!(
        block_on(svc.get_reading_log(&id)),
        Err(ServiceError::NotFound(_))
    ));
    let n: i64 = repo
        .exec_for_test()
        .conn
        .borrow()
        .query_row("SELECT COUNT(*) FROM laps", [], |r| r.get(0))
        .unwrap();
    assert_eq!(n, 0);
    assert!(matches!(
        block_on(svc.delete_reading_log(&id)),
        Err(ServiceError::NotFound(_))
    ));
}

#[test]
fn reading_log_validation() {
    let repo = setup();
    let http = MockHttp::ok();
    let p = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &p);
    block_on(svc.add_book(&http, new_book(ISBN_A, "A"))).unwrap();
    let mk = |v: Value| -> NewReadingLog { serde_json::from_value(v).unwrap() };
    let base = |extra: Value| {
        let mut v = json!({"isbn": ISBN_A, "sessionDurationSec": 10, "page": [1, 2]});
        v.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        v
    };
    let bad = |v: Value| {
        matches!(
            block_on(svc.create_reading_log(mk(v))),
            Err(ServiceError::BadRequest(_))
        )
    };
    assert!(bad(base(json!({"rating": 6}))));
    assert!(bad(base(json!({"page": [10, 2]}))));
    assert!(bad(base(json!({"createdAt": "yesterday"}))));
    assert!(bad(base(json!({"sessionDurationSec": 99999999}))));
    assert!(bad(base(
        json!({"laps": [{"elapsedMs": 1, "createdAt": "x"}]})
    )));
    // 本が本棚に無ければ 404。ログもラップも作られない。
    let r = block_on(svc.create_reading_log(mk(json!({"isbn": ISBN_B, "sessionDurationSec": 1, "page": [1, 2], "laps": [{"elapsedMs": 1}]}))));
    assert!(matches!(r, Err(ServiceError::NotFound(_))));
    let n: i64 = repo
        .exec_for_test()
        .conn
        .borrow()
        .query_row(
            "SELECT (SELECT COUNT(*) FROM reading_logs) + (SELECT COUNT(*) FROM laps)",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(n, 0);
    // 更新も検証する
    let id = block_on(svc.create_reading_log(mk(base(json!({})))))
        .unwrap()
        .id
        .unwrap();
    let patch: ReadingLogPatch = serde_json::from_value(json!({"page": [9, 3]})).unwrap();
    assert!(matches!(
        block_on(svc.update_reading_log(&id, patch)),
        Err(ServiceError::BadRequest(_))
    ));
    // 型が違う入力は JSON を読む段階で弾かれる
    assert!(serde_json::from_value::<NewReadingLog>(
        json!({"isbn": ISBN_A, "sessionDurationSec": -1, "page": [1, 2]})
    )
    .is_err());
    assert!(serde_json::from_value::<NewReadingLog>(
        json!({"isbn": ISBN_A, "sessionDurationSec": 1})
    )
    .is_err());
}

#[test]
fn stats_reflect_logs() {
    let repo = setup();
    let http = MockHttp::ok();
    let p = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &p);
    block_on(svc.add_book(&http, new_book(ISBN_A, "A"))).unwrap();
    block_on(svc.create_reading_log(new_log(ISBN_A))).unwrap();
    let s = block_on(svc.get_stats()).unwrap();
    assert_eq!(
        (s.books, s.sessions, s.total_reading_sec, s.total_pages),
        (1, 1, 1200, 29)
    );
}

// ---------------- export ----------------

/// RFC 4180 の CSV を読む (テスト用)。引用符内のカンマ、改行、"" に対応する。
fn parse_csv(input: &str) -> Vec<Vec<String>> {
    let mut rows = vec![];
    let mut row = vec![];
    let mut cell = String::new();
    let mut quoted = false;
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        match (quoted, c) {
            (true, '"') if chars.peek() == Some(&'"') => {
                chars.next();
                cell.push('"');
            }
            (true, '"') => quoted = false,
            (true, c) => cell.push(c),
            (false, '"') => quoted = true,
            (false, ',') => row.push(std::mem::take(&mut cell)),
            (false, '\r') => {}
            (false, '\n') => {
                row.push(std::mem::take(&mut cell));
                rows.push(std::mem::take(&mut row));
            }
            (false, c) => cell.push(c),
        }
    }
    assert!(!quoted, "unterminated quote");
    if !cell.is_empty() || !row.is_empty() {
        row.push(cell);
        rows.push(row);
    }
    rows
}

fn seeded_export() -> Export {
    let repo = setup();
    let http = MockHttp::ok();
    let p = token_user("alice", &["read", "write", "export"]);
    let svc = Service::new(&repo, &p);
    // 記号、改行、日本語、空の項目を含める
    let tricky: NewBook = serde_json::from_value(json!({
        "isbn": ISBN_B, "title": "タイトル, \"引用\"\n二行目", "seriesTitle": "シリーズ",
        "authors": ["山田, 太郎", "Smith \"J\""], "publisher": "", "year": 0, "pageCount": 0, "imageUrl": "https://x/y?a=1,2"
    })).unwrap();
    block_on(svc.add_book(&http, tricky)).unwrap();
    block_on(svc.add_book(&http, new_book(ISBN_A, "Plain"))).unwrap();
    let log = block_on(svc.create_reading_log(new_log(ISBN_A))).unwrap();
    let no_rating: NewReadingLog = serde_json::from_value(json!({"isbn": ISBN_B, "createdAt": "2026-03-02T00:00:00+00:00", "sessionDurationSec": 0, "page": [0, 0], "laps": [{"elapsedMs": 0, "createdAt": "2026-03-02T00:00:01+00:00"}]})).unwrap();
    block_on(svc.create_reading_log(no_rating)).unwrap();
    assert!(log.id.is_some());
    // 他人のデータは含まれない
    let bob = token_user("bob", &["write"]);
    block_on(Service::new(&repo, &bob).add_book(&http, new_book(ISBN_A, "Bob"))).unwrap();
    block_on(svc.export()).unwrap()
}

#[test]
fn export_json_roundtrips_without_loss() {
    let export = seeded_export();
    assert_eq!(export.books.len(), 2);
    assert_eq!(export.reading_logs.len(), 2);
    assert_eq!(export.laps.len(), 2);

    let json = export.to_json().unwrap();
    let back: Export = serde_json::from_str(&json).unwrap();
    assert_eq!(back, export);
    let v: Value = serde_json::from_str(&json).unwrap();
    for key in [
        "formatVersion",
        "exportedAt",
        "books",
        "readingLogs",
        "laps",
    ] {
        assert!(v.get(key).is_some(), "missing {}", key);
    }
    assert!(v["laps"][0]["readingLogId"].is_string());
}

#[test]
fn export_csv_roundtrips_without_loss() {
    let export = seeded_export();
    let csv = export.to_csv();
    let rows = parse_csv(&csv);
    let header = &rows[0];
    assert_eq!(header.len(), super::export::CSV_HEADER.len());
    assert!(
        rows.iter().all(|r| r.len() == header.len()),
        "all rows have the same width"
    );
    let col =
        |row: &Vec<String>, name: &str| row[header.iter().position(|h| h == name).unwrap()].clone();
    let of = |kind: &str| {
        rows[1..]
            .iter()
            .filter(|r| r[0] == kind)
            .collect::<Vec<_>>()
    };

    let books = of("book");
    let logs = of("log");
    let laps = of("lap");
    assert_eq!((books.len(), logs.len(), laps.len()), (2, 2, 2));

    let opt = |s: String| Some(s).filter(|s| !s.is_empty());
    let rebuilt_books: Vec<LibraryBook> = books
        .iter()
        .map(|r| LibraryBook {
            isbn: col(r, "isbn").parse().unwrap(),
            title: col(r, "title"),
            series_title: opt(col(r, "series_title")),
            authors: serde_json::from_str(&col(r, "authors")).unwrap(),
            publisher: col(r, "publisher"),
            year: col(r, "year").parse().unwrap(),
            page_count: col(r, "page_count").parse().unwrap(),
            image_url: col(r, "image_url"),
            ndc: None,
            added_at: col(r, "added_at"),
            status: opt(col(r, "status")),
            rating: opt(col(r, "rating")).map(|s| s.parse().unwrap()),
        })
        .collect();
    assert_eq!(rebuilt_books, export.books);

    let rebuilt_logs: Vec<ReadingLog> = logs
        .iter()
        .map(|r| ReadingLog {
            id: opt(col(r, "id")),
            isbn: col(r, "isbn").parse().unwrap(),
            created_at: col(r, "created_at"),
            session_duration_sec: col(r, "session_duration_sec").parse().unwrap(),
            page: [
                col(r, "page_start").parse().unwrap(),
                col(r, "page_end").parse().unwrap(),
            ],
            rating: opt(col(r, "rating")).map(|s| s.parse().unwrap()),
        })
        .collect();
    assert_eq!(rebuilt_logs, export.reading_logs);

    let rebuilt_laps: Vec<crate::db::repo_v1::LapRow> = laps
        .iter()
        .map(|r| crate::db::repo_v1::LapRow {
            id: col(r, "id"),
            reading_log_id: col(r, "parent_id"),
            elapsed_ms: col(r, "elapsed_ms").parse().unwrap(),
            note: opt(col(r, "note")),
            ref_page: opt(col(r, "ref_page")).map(|s| s.parse().unwrap()),
            created_at: col(r, "created_at"),
        })
        .collect();
    assert_eq!(rebuilt_laps, export.laps);
    // ラップの親ログは実在する
    assert!(rebuilt_laps.iter().all(|l| rebuilt_logs
        .iter()
        .any(|g| g.id.as_deref() == Some(&l.reading_log_id))));
}

#[test]
fn export_format_parsing() {
    assert_eq!(ExportFormat::parse("json"), Some(ExportFormat::Json));
    assert_eq!(ExportFormat::parse("csv"), Some(ExportFormat::Csv));
    assert_eq!(ExportFormat::parse("xml"), None);
    assert!(ExportFormat::Csv.content_type().starts_with("text/csv"));
    let empty = Export {
        format_version: 1,
        exported_at: "t".into(),
        books: vec![],
        reading_logs: vec![],
        laps: vec![],
    };
    assert_eq!(parse_csv(&empty.to_csv()).len(), 1, "header only");
}

#[test]
fn internal_errors_do_not_leak_details() {
    let e = ServiceError::from(DbError::Query("SELECT secret FROM x".to_string()));
    assert_eq!(e.status(), 500);
    assert_eq!(e.message(), "Internal error");
    assert_eq!(ServiceError::from(DbError::NotFound).status(), 404);
}

// ---------------- migration ----------------

#[test]
fn migration_creates_api_tokens_and_matches_schema_sql() {
    let migration = include_str!("../../migrations/0002_api_tokens.sql");
    let body: String = migration
        .lines()
        .filter(|l| !l.trim_start().starts_with("--"))
        .collect::<Vec<_>>()
        .join("\n");
    // schema.sql (新規 DB 用) は同じ定義を持つ
    assert!(include_str!("../db/schema.sql").contains(body.trim()));

    // 既存 DB (api_tokens が無い) に追加マイグレーションだけで作れる。2 回流しても壊れない。
    let exec = SqliteExec::new();
    let conn = exec.conn.borrow();
    conn.execute_batch("DROP TABLE api_tokens;").unwrap();
    conn.execute_batch(migration).unwrap();
    conn.execute_batch(migration).unwrap();
    conn.execute(
        "INSERT INTO users (id, google_id, email, created_at, last_login_at) VALUES ('u', 'g', 'e', 'n', 'n')",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO api_tokens (id, user_id, name, token_hash, token_prefix, scopes, created_at) VALUES ('1', 'u', 'n', 'h', 'p', 'read', 'n')",
        [],
    )
    .unwrap();
    // ハッシュは一意
    assert!(conn
        .execute(
            "INSERT INTO api_tokens (id, user_id, name, token_hash, token_prefix, scopes, created_at) VALUES ('2', 'u', 'n', 'h', 'p', 'read', 'n')",
            [],
        )
        .is_err());
    // ユーザーを消すとトークンも消える
    conn.execute("DELETE FROM users WHERE id = 'u'", [])
        .unwrap();
    let n: i64 = conn
        .query_row("SELECT COUNT(*) FROM api_tokens", [], |r| r.get(0))
        .unwrap();
    assert_eq!(n, 0);
}

#[test]
fn ndc_migration_adds_nullable_column_to_existing_books() {
    let exec = SqliteExec::new();
    let conn = exec.conn.borrow();
    // 本番と同じ、ndc の無い books_master に既存の本がある状態
    conn.execute_batch("ALTER TABLE books_master DROP COLUMN ndc;")
        .unwrap();
    conn.execute(
        "INSERT INTO books_master (isbn, title, authors) VALUES (?1, 't', '[]')",
        [ISBN_A],
    )
    .unwrap();
    conn.execute_batch(include_str!("../../migrations/0003_books_master_ndc.sql"))
        .unwrap();
    let ndc: Option<String> = conn
        .query_row("SELECT ndc FROM books_master", [], |r| r.get(0))
        .unwrap();
    assert_eq!(ndc, None);
}

fn search(
    svc: &Service<'_, SqliteExec>,
    http: &MockHttp,
    isbn: Option<u64>,
    q: Option<&str>,
) -> ServiceResult<Vec<Book>> {
    block_on(svc.search_books(
        http,
        SearchBooksArgs {
            isbn: isbn.map(IsbnArg),
            q: q.map(str::to_string),
        },
    ))
}

#[test]
fn manual_books_are_searchable_by_other_users_and_survive_ndl_failure() {
    let repo = setup();
    let ok = MockHttp::ok();
    let alice = token_user("alice", &["read", "write"]);
    let mut nb = new_book(ISBN_B, "x");
    nb.isbn = None;
    nb.title = Some("同人誌 100%".to_string());
    block_on(Service::new(&repo, &alice).add_book(&ok, nb)).unwrap();

    let bob = token_user("bob", &["read"]);
    let svc = Service::new(&repo, &bob);
    let down = MockHttp::failing();
    // タイトルの部分一致 (NDL は呼ばない)
    let found = search(&svc, &down, None, Some("同人誌")).unwrap();
    assert_eq!(found.len(), 1);
    assert!(is_manual_id(found[0].isbn));
    assert_eq!(down.calls(), 0);
    // % はワイルドカードではない
    assert!(search(&svc, &down, None, Some("%x")).unwrap().is_empty());
    // 著者の部分一致
    assert_eq!(search(&svc, &down, None, Some("著者")).unwrap().len(), 1);
    // 内部 ID の一致
    assert_eq!(
        search(&svc, &down, Some(found[0].isbn), None)
            .unwrap()
            .len(),
        1
    );
    // isbn も q も無ければ 400
    assert!(search(&svc, &down, None, None).is_err());
    // bob の本棚には何も入らない
    assert!(block_on(svc.list_books(Default::default()))
        .unwrap()
        .items
        .is_empty());
}

#[test]
fn search_merges_master_and_ndl_without_duplicates_and_survives_ndl_failure() {
    let repo = setup();
    let ok = MockHttp::ok();
    let alice = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &alice);
    // 手で直された値
    block_on(repo.upsert_books_master(&[Book {
        isbn: ISBN_A,
        title: "手で直したタイトル".to_string(),
        series_title: None,
        authors: vec![],
        publisher: String::new(),
        year: 0,
        page_count: 0,
        image_url: String::new(),
        ndc: None,
        created_at: None,
    }]))
    .unwrap();
    let found = search(&svc, &ok, Some(ISBN_A), None).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].title, "手で直したタイトル");
    // 空の項目だけ NDL の値で補われる
    assert_eq!(found[0].publisher, "出版社名");
    let stored = block_on(repo.find_master_book(ISBN_A)).unwrap().unwrap();
    assert_eq!(stored.title, "手で直したタイトル");
    assert_eq!(stored.publisher, "出版社名");
    assert_eq!(stored.authors, vec!["山田太郎".to_string()]);
    assert_eq!(stored.page_count, 203);

    // NDL の障害時も検索結果を返す。
    let down = MockHttp::failing();
    assert_eq!(search(&svc, &down, Some(ISBN_A), None).unwrap().len(), 1);
    assert!(search(&svc, &down, Some(ISBN_B), None).unwrap().is_empty());
}

// ---------------- cover upload ----------------

use std::cell::RefCell;
use std::collections::HashMap;

#[derive(Default)]
struct MemStore(RefCell<HashMap<String, (String, Vec<u8>)>>);

#[async_trait::async_trait(?Send)]
impl CoverStore for MemStore {
    async fn put(&self, key: &str, content_type: &str, bytes: Vec<u8>) -> Result<(), String> {
        self.0
            .borrow_mut()
            .insert(key.to_string(), (content_type.to_string(), bytes));
        Ok(())
    }
    async fn delete(&self, key: &str) -> Result<(), String> {
        self.0.borrow_mut().remove(key);
        Ok(())
    }
}

fn png(extra: usize) -> Vec<u8> {
    let mut v = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    v.resize(8 + extra, 0);
    v
}

fn add_manual(repo: &Repo<SqliteExec>, user: &Principal) -> u64 {
    block_on(Service::new(repo, user).add_book(
        &MockHttp::ok(),
        serde_json::from_value(json!({"title": "表紙なし"})).unwrap(),
    ))
    .unwrap()
    .isbn
}

#[test]
fn upload_cover_stores_image_and_sets_url() {
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let isbn = add_manual(&repo, &alice);
    let store = MemStore::default();
    let svc = Service::new(&repo, &alice);

    let book = block_on(svc.upload_cover(&store, isbn, png(100))).unwrap();
    assert!(book.image_url.starts_with(&format!("/covers/{}-", isbn)));
    assert!(book.image_url.ends_with(".png"));
    let key = book.image_url.trim_start_matches("/covers/");
    assert!(is_valid_cover_key(key));
    assert_eq!(store.0.borrow().get(key).unwrap().0, "image/png");
    // 一覧にも反映される
    let page = block_on(svc.list_books(Default::default())).unwrap();
    assert_eq!(page.items[0].image_url, book.image_url);
}

#[test]
fn upload_cover_works_for_isbn_books_and_all_formats() {
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &alice);
    let isbn = block_on(svc.add_book(
        &MockHttp::ok(),
        serde_json::from_value(json!({"isbn": ISBN_A, "title": "t"})).unwrap(),
    ))
    .unwrap()
    .isbn;
    let store = MemStore::default();
    let mut webp = b"RIFF\0\0\0\0WEBPVP8 ".to_vec();
    webp.resize(64, 0);
    let book = block_on(svc.upload_cover(&store, isbn, webp)).unwrap();
    assert!(book.image_url.ends_with(".webp"));

    let isbn_b = add_manual(&repo, &alice);
    let jpeg = vec![0xFF, 0xD8, 0xFF, 0xE0, 0, 0];
    let book = block_on(svc.upload_cover(&store, isbn_b, jpeg)).unwrap();
    assert!(book.image_url.ends_with(".jpg"));
}

#[test]
fn upload_cover_validates_size_and_format() {
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let isbn = add_manual(&repo, &alice);
    let store = MemStore::default();
    let svc = Service::new(&repo, &alice);

    let big = block_on(svc.upload_cover(&store, isbn, png(MAX_COVER_BYTES))).unwrap_err();
    assert_eq!(big.status(), 413);
    // ちょうど上限は通る
    let mut ok = png(0);
    ok.resize(MAX_COVER_BYTES, 0);
    let mut limit = ok.clone();
    limit[..8].copy_from_slice(&png(0));
    assert!(block_on(svc.upload_cover(&store, isbn, limit)).is_ok());

    let isbn2 = add_manual(&repo, &alice);
    for bad in [vec![], b"GIF89a....".to_vec(), b"<svg></svg>".to_vec()] {
        let e = block_on(svc.upload_cover(&store, isbn2, bad)).unwrap_err();
        assert_eq!(e.status(), 400);
    }
    // 失敗した登録では何も保存されず、URL も変わらない
    assert_eq!(store.0.borrow().len(), 1);
    let page = block_on(svc.list_books(Default::default())).unwrap();
    assert!(page
        .items
        .iter()
        .any(|b| b.isbn == isbn2 && b.image_url.is_empty()));
}

#[test]
fn upload_cover_requires_ownership_and_scope() {
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let bob = token_user("bob", &["read", "write"]);
    let isbn = add_manual(&repo, &alice);
    let store = MemStore::default();

    // 本棚に持っていない人は登録できない (存在も教えない)
    let e = block_on(Service::new(&repo, &bob).upload_cover(&store, isbn, png(10))).unwrap_err();
    assert_eq!(e.status(), 404);
    // write スコープが無いトークンは不可
    let ro = token_user("alice", &["read"]);
    let e = block_on(Service::new(&repo, &ro).upload_cover(&store, isbn, png(10))).unwrap_err();
    assert_eq!(e.status(), 403);
    assert!(store.0.borrow().is_empty());
    let page = block_on(Service::new(&repo, &alice).list_books(Default::default())).unwrap();
    assert_eq!(page.items[0].image_url, "");
}

#[test]
fn upload_cover_never_overwrites_existing_cover() {
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let bob = token_user("bob", &["read", "write"]);
    let isbn = add_manual(&repo, &alice);
    let store = MemStore::default();
    let first = block_on(Service::new(&repo, &alice).upload_cover(&store, isbn, png(10))).unwrap();

    let e = block_on(Service::new(&repo, &alice).upload_cover(&store, isbn, png(20))).unwrap_err();
    assert_eq!(e.status(), 409);

    // 共有マスタなので、同じ本を持つ別ユーザーにも表紙が見え、上書きもできない
    let svc_b = Service::new(&repo, &bob);
    repo_add_user_book(&repo, "bob", isbn);
    let seen = block_on(svc_b.list_books(Default::default())).unwrap();
    assert_eq!(seen.items[0].image_url, first.image_url);
    let e = block_on(svc_b.upload_cover(&store, isbn, png(30))).unwrap_err();
    assert_eq!(e.status(), 409);
    assert_eq!(store.0.borrow().len(), 1);

    // NDL などの外部 URL がある本も同じ
    let svc = Service::new(&repo, &alice);
    let ext = block_on(
        svc.add_book(
            &MockHttp::ok(),
            serde_json::from_value(json!({"title": "x", "imageUrl": "https://example.com/c.jpg"}))
                .unwrap(),
        ),
    )
    .unwrap();
    let e = block_on(svc.upload_cover(&store, ext.isbn, png(10))).unwrap_err();
    assert_eq!(e.status(), 409);
}

#[test]
fn lost_race_removes_stored_object() {
    // 事前チェックの後に別の人が先に登録した場合: 条件付き UPDATE が 0 行になり、保存した画像を消す
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let isbn = add_manual(&repo, &alice);
    let changed = block_on(repo.set_cover_if_empty("alice", isbn, "/covers/1-a.png")).unwrap();
    assert_eq!(changed, 1);
    let changed = block_on(repo.set_cover_if_empty("alice", isbn, "/covers/1-b.png")).unwrap();
    assert_eq!(changed, 0);
    // 持っていない人は 0 行
    let changed = block_on(repo.set_cover_if_empty("bob", isbn, "/covers/1-c.png")).unwrap();
    assert_eq!(changed, 0);
}

fn repo_add_user_book(repo: &Repo<SqliteExec>, user: &str, isbn: u64) {
    repo.exec_for_test()
        .conn
        .borrow()
        .execute(
            "INSERT INTO user_books (id, user_id, isbn, added_at) VALUES (?1, ?2, ?3, 'now')",
            rusqlite::params![format!("ub-{user}"), user, isbn as i64],
        )
        .unwrap();
}

#[test]
fn cover_key_validation() {
    assert!(is_valid_cover_key("9784003101018-01abcxyz.png"));
    for bad in [
        "",
        "../x.png",
        "a-b.gif",
        "1-b/c.png",
        "x-1.png",
        "1-.png",
        "1.png",
        "1-a.png/",
    ] {
        assert!(!is_valid_cover_key(bad), "{bad}");
    }
}

// ---------------- ISDN ----------------

#[test]
fn search_isdn_fetches_from_isdn_jp_and_caches_in_master() {
    let repo = setup();
    let p = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &p);
    let http = MockHttp::ok();
    let args = || -> SearchBooksArgs {
        serde_json::from_value(json!({"isbn": "ISDN278-4-702901-97-8"})).unwrap()
    };
    let found = block_on(svc.search_books(&http, args())).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].isbn, ISDN);
    assert_eq!(found[0].title, "みほん同人誌");
    assert_eq!(
        found[0].image_url,
        "https://isdn.jp/images/thumbs/2784702901978.png"
    );
    assert_eq!(http.calls(), 1);
    // ISDN は国立国会図書館を引かないので NDC は空
    assert_eq!(found[0].ndc, None);
    // 2 回目は自前 DB だけ
    let found = block_on(svc.search_books(&http, args())).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(http.calls(), 1);
}

#[test]
fn search_isdn_failure_is_just_not_found() {
    let repo = setup();
    let p = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &p);
    let http = MockHttp::failing();
    let found = block_on(svc.search_books(
        &http,
        serde_json::from_value(json!({"isbn": ISDN})).unwrap(),
    ))
    .unwrap();
    assert!(found.is_empty());
}

fn openbd_fixture(cover: &str, pages: u32) -> String {
    json!([{ "summary": { "title": "openBD title", "series": "series", "author": "author", "publisher": "publisher", "pubdate": "202401", "cover": cover }, "onix": {"DescriptiveDetail": {"Extent": [{"ExtentType": "11", "ExtentUnit": "03", "ExtentValue": pages.to_string()}]}} }]).to_string()
}

fn scripted_book(http: &MockHttp) -> Vec<Book> {
    let repo = setup();
    let principal = token_user("alice", &["read"]);
    block_on(Service::new(&repo, &principal).search_books(
        http,
        serde_json::from_value(json!({"isbn": ISBN_A})).unwrap(),
    ))
    .unwrap()
}

#[test]
fn master_bibliography_skips_external_search_only_when_complete() {
    for missing in [None, Some("pages"), Some("year"), Some("cover")] {
        let repo = setup();
        let principal = token_user("alice", &["read"]);
        let svc = Service::new(&repo, &principal);
        let book = Book {
            isbn: ISBN_A,
            title: "master title".into(),
            series_title: None,
            authors: vec![],
            publisher: String::new(),
            year: if missing == Some("year") { 0 } else { 2000 },
            page_count: if missing == Some("pages") { 0 } else { 100 },
            image_url: if missing == Some("cover") {
                ""
            } else {
                "/covers/existing.png"
            }
            .into(),
            ndc: None,
            created_at: None,
        };
        block_on(repo.upsert_books_master(&[book])).unwrap();
        let mut script = Script::default();
        script.text.insert(
            "api.openbd.jp".into(),
            Ok(openbd_fixture("https://cover.openbd.jp/a.jpg", 200)),
        );
        let http = MockHttp::scripted(script);
        let found = search(&svc, &http, Some(ISBN_A), None).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].title, "master title");
        assert_eq!(
            found[0].page_count,
            if missing == Some("pages") { 200 } else { 100 }
        );
        assert_eq!(
            found[0].year,
            if missing == Some("year") { 2024 } else { 2000 }
        );
        assert_eq!(
            found[0].image_url,
            if missing == Some("cover") {
                "https://cover.openbd.jp/a.jpg"
            } else {
                "/covers/existing.png"
            }
        );
        let seen = &http.script.as_ref().unwrap().lock().unwrap().seen;
        // 外部を引くときは openBD と、NDC を取るための国立国会図書館
        assert_eq!(
            seen.len(),
            if missing.is_some() { 2 } else { 0 },
            "{missing:?}"
        );
    }
}

#[test]
fn complete_master_book_still_caches_external_cover() {
    let repo = setup();
    let principal = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &principal);
    let book = Book {
        isbn: ISBN_A,
        title: "master title".into(),
        series_title: None,
        authors: vec![],
        publisher: String::new(),
        year: 2000,
        page_count: 100,
        image_url: "https://cover.openbd.jp/a.jpg".into(),
        ndc: None,
        created_at: None,
    };
    block_on(repo.upsert_books_master(&[book])).unwrap();
    let mut script = Script::default();
    script
        .bytes
        .insert("hanmoto.com".into(), Ok(valid_png(30, 40)));
    let http = MockHttp::scripted(script);
    let found = search(&svc, &http, Some(ISBN_A), None).unwrap();
    assert!(http
        .script
        .as_ref()
        .unwrap()
        .lock()
        .unwrap()
        .seen
        .is_empty());
    let store = MemStore::default();
    block_on(svc.cache_cover(&http, &store, &found[0]));
    assert!(block_on(repo.find_master_book(ISBN_A))
        .unwrap()
        .unwrap()
        .image_url
        .starts_with("/covers/"));
    assert_eq!(store.0.borrow().len(), 1);
    assert!(!http
        .script
        .as_ref()
        .unwrap()
        .lock()
        .unwrap()
        .seen
        .is_empty());
}

#[test]
fn openbd_complete_takes_only_ndc_from_ndl() {
    let mut script = Script::default();
    script.text.insert(
        "api.openbd.jp".into(),
        Ok(openbd_fixture("https://cover.openbd.jp/a.jpg", 200)),
    );
    script
        .text
        .insert("ndlsearch.ndl.go.jp/api/".into(), Ok(NDL_XML.into()));
    let http = MockHttp::scripted(script);
    let books = scripted_book(&http);
    assert_eq!(books[0].title, "openBD title");
    assert_eq!(books[0].publisher, "publisher");
    assert_eq!(books[0].page_count, 200);
    assert_eq!(books[0].ndc.as_deref(), Some("913.6"));
    let seen = &http.script.as_ref().unwrap().lock().unwrap().seen;
    assert_eq!(seen.len(), 2);
    assert!(seen[0].contains("openbd.jp") && seen[1].contains("ndlsearch"));
}

/// openBD の書誌が揃う本を登録し、国立国会図書館の応答 `ndl` で NDC がどうなるかを返す
fn ndc_after_add(ndl: Result<String, String>) -> Option<String> {
    let mut script = Script::default();
    script.text.insert(
        "api.openbd.jp".into(),
        Ok(openbd_fixture("https://cover.openbd.jp/a.jpg", 200)),
    );
    script.text.insert("ndlsearch.ndl.go.jp/api/".into(), ndl);
    let http = MockHttp::scripted(script);
    let repo = setup();
    let alice = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &alice);
    let added = block_on(svc.add_book(
        &http,
        serde_json::from_value(json!({"isbn": ISBN_A})).unwrap(),
    ))
    .unwrap();
    assert_eq!(added.title, "openBD title");
    let stored = block_on(repo.find_master_book(ISBN_A)).unwrap().unwrap();
    assert_eq!(stored.ndc, added.ndc);
    added.ndc
}

#[test]
fn add_book_stores_ndc_and_never_fails_because_of_it() {
    assert_eq!(ndc_after_add(Ok(NDL_XML.into())).as_deref(), Some("913.6"));
    let ndl_9th = NDL_XML.replace("class/ndc10/913.6", "class/ndc9/913.6");
    assert_eq!(ndc_after_add(Ok(ndl_9th)).as_deref(), Some("913.6"));
    // 番号の無い応答、該当なし、取得の失敗は NULL のまま登録する
    let no_ndc = NDL_XML.replace(
        r#"<dcterms:subject rdf:resource="http://id.ndl.go.jp/class/ndc10/913.6"/>"#,
        "",
    );
    assert_eq!(ndc_after_add(Ok(no_ndc)), None);
    assert_eq!(
        ndc_after_add(Ok(
            "<searchRetrieveResponse><records/></searchRetrieveResponse>".into()
        )),
        None
    );
    assert_eq!(ndc_after_add(Err("429".into())), None);
    assert_eq!(ndc_after_add(Ok("<broken".into())), None);
}

#[test]
fn ndc_is_in_library_listings() {
    let repo = setup();
    let http = MockHttp::ok();
    let alice = token_user("alice", &["read", "write"]);
    let svc = Service::new(&repo, &alice);
    let added = block_on(svc.add_book(
        &http,
        serde_json::from_value(json!({"isbn": ISBN_A})).unwrap(),
    ))
    .unwrap();
    assert_eq!(added.ndc.as_deref(), Some("913.6"));
    // v1 と MCP の一覧
    let page = block_on(svc.list_books(Default::default())).unwrap();
    assert_eq!(page.items[0].ndc.as_deref(), Some("913.6"));
    assert_eq!(
        serde_json::to_value(&page.items[0]).unwrap()["ndc"],
        json!("913.6")
    );
    // 書架が読む GET /api/books
    let books = block_on(
        repo.find_books(bookie_core::ports::QueryBuilder::new().filter(
            bookie_core::ports::Filter::Eq(
                "user_id".into(),
                bookie_core::ports::FilterValue::String("alice".into()),
            ),
        )),
    )
    .unwrap();
    assert_eq!(
        serde_json::to_value(&books[0]).unwrap()["ndc"],
        json!("913.6")
    );
    // 手入力の本は NULL。書誌マスタにある番号は、番号を持たない登録で消えない
    let manual = block_on(svc.add_book(
        &http,
        serde_json::from_value(json!({"title": "手入力"})).unwrap(),
    ))
    .unwrap();
    assert_eq!(manual.ndc, None);
    let bob = token_user("bob", &["read", "write"]);
    let bobs = block_on(Service::new(&repo, &bob).add_book(&http, new_book(ISBN_A, "x"))).unwrap();
    assert_eq!(bobs.ndc.as_deref(), Some("913.6"));
    // ISDN の本も NULL で登録でき、国立国会図書館は引かない
    let isdn_http = MockHttp::ok();
    let isdn = block_on(svc.add_book(
        &isdn_http,
        serde_json::from_value(json!({"isbn": ISDN})).unwrap(),
    ))
    .unwrap();
    assert_eq!(isdn.ndc, None);
    assert_eq!(isdn_http.calls(), 1);
}

#[test]
fn openbd_survives_ndl_timeout_and_amazon_captcha() {
    let mut script = Script::default();
    script
        .text
        .insert("api.openbd.jp".into(), Ok(openbd_fixture("", 0)));
    script.text.insert(
        "ndlsearch.ndl.go.jp/api/".into(),
        Err("NDL request timed out".into()),
    );
    script.text.insert(
        "amazon.co.jp".into(),
        Ok("<html>amazon CAPTCHA</html>".into()),
    );
    let http = MockHttp::scripted(script);
    let books = scripted_book(&http);
    assert_eq!(books[0].title, "openBD title");
    assert_eq!(books[0].page_count, 0);
    let seen = &http.script.as_ref().unwrap().lock().unwrap().seen;
    assert_eq!(seen.len(), 3);
    assert!(
        seen[0].contains("openbd.jp")
            && seen[1].contains("ndlsearch")
            && seen[2].contains("amazon.co.jp")
    );
}

#[test]
fn amazon_pages_and_direct_image_fill_missing_fields() {
    let mut script = Script::default();
    script
        .text
        .insert("api.openbd.jp".into(), Ok(openbd_fixture("", 0)));
    script
        .text
        .insert("ndlsearch.ndl.go.jp/api/".into(), Err("429".into()));
    script.text.insert(
        "amazon.co.jp".into(),
        Ok(include_str!("fixtures/amazon.html").into()),
    );
    script.bytes.insert(
        "m.media-amazon.com/images/P/4003101014".into(),
        Ok(valid_png(30, 40)),
    );
    let http = MockHttp::scripted(script);
    let repo = setup();
    let principal = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &principal);
    let book = block_on(svc.search_books(
        &http,
        serde_json::from_value(json!({"isbn": ISBN_A})).unwrap(),
    ))
    .unwrap()
    .remove(0);
    assert_eq!(book.page_count, 564);
    let store = MemStore::default();
    block_on(svc.cache_cover(&http, &store, &book));
    assert!(block_on(repo.find_master_book(ISBN_A))
        .unwrap()
        .unwrap()
        .image_url
        .starts_with("/covers/"));
    let seen = &http.script.as_ref().unwrap().lock().unwrap().seen;
    assert!(seen
        .iter()
        .any(|u| u.contains("m.media-amazon.com/images/P/4003101014")));
}

fn valid_png(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = vec![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
    bytes.extend(width.to_be_bytes());
    bytes.extend(height.to_be_bytes());
    bytes.resize(1200, 0);
    bytes
}

fn cover_case(image: Result<Vec<u8>, String>, original: &str) -> (String, usize, Vec<String>) {
    let repo = setup();
    let principal = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &principal);
    let book = Book {
        isbn: ISBN_A,
        title: "title".into(),
        series_title: None,
        authors: vec![],
        publisher: "".into(),
        year: 0,
        page_count: 0,
        image_url: original.into(),
        ndc: None,
        created_at: None,
    };
    block_on(repo.upsert_books_master(&[book.clone()])).unwrap();
    let mut script = Script::default();
    script.bytes.insert("hanmoto.com".into(), image);
    let http = MockHttp::scripted(script);
    let store = MemStore::default();
    block_on(svc.cache_cover(&http, &store, &book));
    let saved = block_on(repo.find_master_book(ISBN_A))
        .unwrap()
        .unwrap()
        .image_url;
    let len = store.0.borrow().len();
    let seen = http.script.unwrap().into_inner().unwrap().seen;
    (saved, len, seen)
}

#[test]
fn cover_cache_success_and_failure_modes() {
    let external = "https://cover.openbd.jp/example.jpg";
    let (saved, count, _) = cover_case(Ok(valid_png(30, 40)), external);
    assert!(saved.starts_with("/covers/"));
    assert_eq!(count, 1);
    for invalid in [
        Ok(vec![0; MAX_COVER_BYTES + 1]),
        Ok(vec![1; 1200]),
        Ok(valid_png(1, 1)),
        Err("403".into()),
    ] {
        let (saved, count, _) = cover_case(invalid, external);
        assert_eq!(saved, external);
        assert_eq!(count, 0);
    }
    let (saved, count, seen) = cover_case(Ok(valid_png(30, 40)), "/covers/manual.png");
    assert_eq!(saved, "/covers/manual.png");
    assert_eq!(count, 0);
    assert!(seen.is_empty());
}

#[test]
fn cover_cache_isdn_allows_only_trusted_url() {
    for (url, allowed) in [
        ("https://isdn.jp/images/thumbs/2784702901978.png", true),
        ("https://isdn.jp.attacker.example/image.png", false),
        ("http://isdn.jp/image.png", false),
    ] {
        let repo = setup();
        let principal = token_user("alice", &["read"]);
        let svc = Service::new(&repo, &principal);
        let book = Book {
            isbn: ISDN,
            title: "title".into(),
            series_title: None,
            authors: vec![],
            publisher: "".into(),
            year: 0,
            page_count: 0,
            image_url: url.into(),
            ndc: None,
            created_at: None,
        };
        block_on(repo.upsert_books_master(&[book.clone()])).unwrap();
        let image = valid_png(30, 40);
        let mut script = Script::default();
        script.bytes.insert(url.into(), Ok(image.clone()));
        let http = MockHttp::scripted(script);
        let store = MemStore::default();
        block_on(svc.cache_cover(&http, &store, &book));
        let saved = block_on(repo.find_master_book(ISDN))
            .unwrap()
            .unwrap()
            .image_url;
        let seen = &http.script.as_ref().unwrap().lock().unwrap().seen;
        if allowed {
            assert_eq!(seen, &[url]);
            assert!(saved.starts_with(&format!("/covers/{ISDN}-")));
            let objects = store.0.borrow();
            let (mime, bytes) = objects.get(saved.trim_start_matches("/covers/")).unwrap();
            assert_eq!(mime, "image/png");
            assert_eq!(bytes, &image);
            assert_eq!(objects.len(), 1);
        } else {
            assert!(seen.is_empty());
            assert_eq!(saved, url);
            assert!(store.0.borrow().is_empty());
        }
    }
}

#[test]
fn cover_cache_rejects_untrusted_hosts() {
    let (_, _, seen) = cover_case(
        Err("403".into()),
        "https://cover.openbd.jp.attacker.example/image.jpg",
    );
    assert!(seen.iter().all(|url| !url.contains("attacker")));
}

#[test]
fn cache_does_not_overwrite_a_concurrent_manual_cover() {
    let repo = setup();
    let principal = token_user("alice", &["read"]);
    let svc = Service::new(&repo, &principal);
    let mut book = Book {
        isbn: ISBN_A,
        title: "title".into(),
        series_title: None,
        authors: vec![],
        publisher: "".into(),
        year: 0,
        page_count: 0,
        image_url: "/covers/manual.png".into(),
        ndc: None,
        created_at: None,
    };
    block_on(repo.upsert_books_master(&[book.clone()])).unwrap();
    book.image_url = "https://cover.openbd.jp/old.jpg".into();
    let mut script = Script::default();
    script
        .bytes
        .insert("hanmoto.com".into(), Ok(valid_png(30, 40)));
    block_on(svc.cache_cover(&MockHttp::scripted(script), &MemStore::default(), &book));
    assert_eq!(
        block_on(repo.find_master_book(ISBN_A))
            .unwrap()
            .unwrap()
            .image_url,
        "/covers/manual.png"
    );
}

#[test]
fn amazon_can_provide_a_book_when_other_sources_fail() {
    let mut script = Script::default();
    script.text.insert(
        "amazon.co.jp".into(),
        Ok(include_str!("fixtures/amazon.html").into()),
    );
    let books = scripted_book(&MockHttp::scripted(script));
    assert_eq!(books[0].title, "書名");
    assert_eq!(books[0].page_count, 564);
}

#[test]
fn ndl_fills_missing_fields_without_overwriting_openbd() {
    let mut script = Script::default();
    script
        .text
        .insert("api.openbd.jp".into(), Ok(openbd_fixture("", 0)));
    script
        .text
        .insert("ndlsearch.ndl.go.jp/api/".into(), Ok(NDL_XML.into()));
    script.text.insert("amazon.co.jp".into(), Err("503".into()));
    let http = MockHttp::scripted(script);
    let books = scripted_book(&http);
    assert_eq!(books[0].title, "openBD title");
    assert_eq!(books[0].year, 2024);
    assert_eq!(books[0].page_count, 203);
    let seen = &http.script.as_ref().unwrap().lock().unwrap().seen;
    assert!(
        seen[0].contains("openbd.jp")
            && seen[1].contains("ndlsearch")
            && seen[2].contains("amazon.co.jp")
    );
}

#[test]
fn cover_host_allowlist_accepts_hanmoto_cdn_only() {
    assert!(super::allowed_url(
        "https://img.hanmoto.com/bd/img/test.jpg"
    ));
    assert!(!super::allowed_url(
        "http://img.hanmoto.com/bd/img/test.jpg"
    ));
    assert!(!super::allowed_url(
        "https://img.hanmoto.com.attacker.example/a.jpg"
    ));
    assert!(!super::allowed_url("https://archive.org/a.jpg"));
}
