//! MCP の JSON-RPC 処理のテスト。

use futures::executor::block_on;
use serde_json::{json, Value};

use super::*;
use crate::db::repo::Repo;
use crate::db::test_support::SqliteExec;
use crate::principal::Principal;
use crate::service::tests::{setup, token_user, MockHttp, ISBN_A, ISBN_B};

fn rpc(
    repo: &Repo<SqliteExec>,
    principal: &Principal,
    http: &MockHttp,
    msg: Value,
) -> Option<Value> {
    block_on(handle_message(&Service::new(repo, principal), http, msg))
}

fn req(id: Value, method: &str, params: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params})
}

/// JSON-RPC 2.0 の応答として正しいか (id の一致、result と error のどちらか一方だけ)
fn assert_valid_response(resp: &Value, id: &Value) {
    assert_eq!(resp["jsonrpc"], "2.0");
    assert_eq!(&resp["id"], id);
    assert!(
        resp.get("result").is_some() ^ resp.get("error").is_some(),
        "exactly one of result/error: {}",
        resp
    );
    if let Some(err) = resp.get("error") {
        assert!(err["code"].is_i64() && err["message"].is_string());
    }
}

struct Fixture {
    repo: Repo<SqliteExec>,
    http: MockHttp,
    full: Principal,
}

impl Fixture {
    fn new() -> Self {
        Fixture {
            repo: setup(),
            http: MockHttp::ok(),
            full: token_user("alice", &["read", "write", "export"]),
        }
    }

    fn call(&self, p: &Principal, id: Value, method: &str, params: Value) -> Value {
        let resp = rpc(&self.repo, p, &self.http, req(id.clone(), method, params)).unwrap();
        assert_valid_response(&resp, &id);
        resp
    }

    /// tools/call の結果 (isError, text)
    fn tool(&self, p: &Principal, name: &str, args: Value) -> (bool, String) {
        let resp = self.call(
            p,
            json!(1),
            "tools/call",
            json!({"name": name, "arguments": args}),
        );
        let result = &resp["result"];
        assert_eq!(result["content"][0]["type"], "text");
        (
            result["isError"].as_bool().unwrap(),
            result["content"][0]["text"].as_str().unwrap().to_string(),
        )
    }

    fn tool_json(&self, p: &Principal, name: &str, args: Value) -> Value {
        let (is_error, text) = self.tool(p, name, args);
        assert!(!is_error, "{} failed: {}", name, text);
        serde_json::from_str(&text).unwrap()
    }
}

#[test]
fn initialize_negotiates_version_and_declares_tools() {
    let f = Fixture::new();
    for v in SUPPORTED_VERSIONS {
        let r = f.call(&f.full, json!(0), "initialize", json!({
            "protocolVersion": v, "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}
        }));
        assert_eq!(r["result"]["protocolVersion"], v);
    }
    let r = f.call(
        &f.full,
        json!("init-1"),
        "initialize",
        json!({"protocolVersion": "1999-01-01"}),
    );
    assert_eq!(r["result"]["protocolVersion"], "2025-11-25");
    assert!(r["result"]["capabilities"]["tools"].is_object());
    assert_eq!(r["result"]["serverInfo"]["name"], "bookie-clicker");
    assert!(r["result"]["serverInfo"]["version"].is_string());
    // サーバが宣言していない機能は広告しない
    assert!(r["result"]["capabilities"].get("resources").is_none());

    let r = f.call(&f.full, json!(2), "initialize", json!({}));
    assert_eq!(r["error"]["code"], -32602);
}

#[test]
fn ping_and_unknown_methods() {
    let f = Fixture::new();
    assert_eq!(
        f.call(&f.full, json!(7), "ping", Value::Null)["result"],
        json!({})
    );
    let r = f.call(&f.full, json!(8), "resources/list", json!({}));
    assert_eq!(r["error"]["code"], -32601);
}

#[test]
fn notifications_and_client_responses_get_no_body() {
    let f = Fixture::new();
    let note = json!({"jsonrpc": "2.0", "method": "notifications/initialized"});
    assert_eq!(rpc(&f.repo, &f.full, &f.http, note), None);
    let unknown_note = json!({"jsonrpc": "2.0", "method": "whatever"});
    assert_eq!(rpc(&f.repo, &f.full, &f.http, unknown_note), None);
    let client_response = json!({"jsonrpc": "2.0", "id": 5, "result": {}});
    assert_eq!(rpc(&f.repo, &f.full, &f.http, client_response), None);
}

#[test]
fn malformed_requests_are_invalid_request() {
    let f = Fixture::new();
    let batch = rpc(
        &f.repo,
        &f.full,
        &f.http,
        json!([req(json!(1), "ping", Value::Null)]),
    )
    .unwrap();
    assert_eq!(batch["error"]["code"], -32600);
    assert_eq!(batch["id"], Value::Null);
    let wrong_version = rpc(
        &f.repo,
        &f.full,
        &f.http,
        json!({"jsonrpc": "1.0", "id": 3, "method": "ping"}),
    )
    .unwrap();
    assert_eq!(wrong_version["error"]["code"], -32600);
    assert_eq!(wrong_version["id"], 3);
    let no_method = rpc(
        &f.repo,
        &f.full,
        &f.http,
        json!({"jsonrpc": "2.0", "id": 4}),
    )
    .unwrap();
    assert_eq!(no_method["error"]["code"], -32600);
    assert_eq!(
        rpc(&f.repo, &f.full, &f.http, json!("ping")).unwrap()["error"]["code"],
        -32600
    );
    assert_eq!(parse_error()["error"]["code"], -32700);
}

#[test]
fn string_and_number_ids_are_echoed() {
    let f = Fixture::new();
    for id in [json!(42), json!("abc"), json!(0)] {
        f.call(&f.full, id, "ping", Value::Null);
    }
}

#[test]
fn tools_list_shows_every_tool_with_a_schema() {
    let f = Fixture::new();
    let r = f.call(&f.full, json!(1), "tools/list", json!({}));
    let tools = r["result"]["tools"].as_array().unwrap();
    let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    for expected in [
        "search_books",
        "add_book",
        "list_books",
        "log_reading_session",
        "list_reading_logs",
        "update_reading_log",
        "delete_reading_log",
        "list_laps",
        "add_laps",
        "get_stats",
        "export_data",
    ] {
        assert!(names.contains(&expected), "missing {}", expected);
    }
    for t in tools {
        assert!(t["description"].as_str().is_some_and(|d| !d.is_empty()));
        assert_eq!(t["inputSchema"]["type"], "object");
        assert!(t["annotations"]["readOnlyHint"].is_boolean());
    }
    let delete = tools
        .iter()
        .find(|t| t["name"] == "delete_reading_log")
        .unwrap();
    assert_eq!(delete["annotations"]["destructiveHint"], true);
    let list = tools.iter().find(|t| t["name"] == "list_books").unwrap();
    assert_eq!(list["annotations"]["readOnlyHint"], true);
}

#[test]
fn tools_list_only_shows_tools_the_token_can_call() {
    let f = Fixture::new();
    let names = |p: &Principal| -> Vec<String> {
        f.call(p, json!(1), "tools/list", json!({}))["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["name"].as_str().unwrap().to_string())
            .collect()
    };
    let ro = names(&token_user("alice", &["read"]));
    assert!(ro.contains(&"list_books".to_string()));
    assert!(!ro.contains(&"add_book".to_string()));
    assert!(!ro.contains(&"export_data".to_string()));
    let ex = names(&token_user("alice", &["export"]));
    assert_eq!(ex, vec!["export_data".to_string()]);
}

#[test]
fn tools_call_end_to_end() {
    let f = Fixture::new();
    let p = &f.full;

    let found = f.tool_json(p, "search_books", json!({"isbn": "9784003101018"}));
    assert_eq!(found[0]["title"], "NDL タイトル");

    let book = f.tool_json(p, "add_book", json!({"isbn": ISBN_A}));
    assert_eq!(book["isbn"], ISBN_A);
    assert_eq!(book["title"], "NDL タイトル");
    f.tool_json(
        p,
        "add_book",
        json!({"isbn": ISBN_B, "title": "手入力", "authors": ["著者"]}),
    );

    let books = f.tool_json(p, "list_books", json!({"q": "手入力"}));
    assert_eq!(books["items"].as_array().unwrap().len(), 1);
    assert_eq!(books["items"][0]["isbn"], ISBN_B);

    let log = f.tool_json(
        p,
        "log_reading_session",
        json!({
            "isbn": ISBN_A, "sessionDurationSec": 1800, "page": [10, 40], "rating": 5,
            "createdAt": "2026-03-01T10:00:00+09:00",
            "laps": [{"elapsedMs": 1000, "note": "ここ"}]
        }),
    );
    let id = log["id"].as_str().unwrap().to_string();
    assert_eq!(log["page"], json!([10, 40]));

    let logs = f.tool_json(p, "list_reading_logs", json!({"isbn": ISBN_A}));
    assert_eq!(logs["items"].as_array().unwrap().len(), 1);
    assert_eq!(
        f.tool_json(p, "list_reading_logs", json!({"isbn": ISBN_B}))["items"],
        json!([])
    );

    let updated = f.tool_json(
        p,
        "update_reading_log",
        json!({"id": id, "rating": null, "sessionDurationSec": 60}),
    );
    assert_eq!(updated["rating"], Value::Null);
    assert_eq!(updated["sessionDurationSec"], 60);
    assert_eq!(updated["page"], json!([10, 40]));

    let laps = f.tool_json(p, "list_laps", json!({"readingLogId": id}));
    assert_eq!(laps["items"][0]["note"], "ここ");
    let added = f.tool_json(
        p,
        "add_laps",
        json!({"readingLogId": id, "laps": [{"elapsedMs": 5}]}),
    );
    assert_eq!(added["items"].as_array().unwrap().len(), 1);
    assert_eq!(
        f.tool_json(p, "list_laps", json!({"readingLogId": id}))["items"]
            .as_array()
            .unwrap()
            .len(),
        2
    );

    let stats = f.tool_json(p, "get_stats", json!({}));
    assert_eq!(
        (
            stats["books"].as_u64(),
            stats["sessions"].as_u64(),
            stats["totalReadingSec"].as_u64()
        ),
        (Some(2), Some(1), Some(60))
    );

    let export = f.tool_json(p, "export_data", json!({}));
    assert_eq!(export["books"].as_array().unwrap().len(), 2);
    assert_eq!(export["laps"].as_array().unwrap().len(), 2);
    let (is_err, csv) = f.tool(p, "export_data", json!({"format": "csv"}));
    assert!(!is_err && csv.starts_with("record_type,id,parent_id,isbn"));

    let deleted = f.tool_json(p, "delete_reading_log", json!({"id": id}));
    assert_eq!(deleted["deleted"], id);
    assert_eq!(
        f.tool_json(p, "list_reading_logs", json!({}))["items"],
        json!([])
    );
}

#[test]
fn tool_failures_are_reported_as_is_error_results() {
    let f = Fixture::new();
    let p = &f.full;
    // 検証エラー、未所持の本、存在しない ID、不正な引数
    let (e, msg) = f.tool(
        p,
        "log_reading_session",
        json!({"isbn": ISBN_A, "sessionDurationSec": 1, "page": [1, 2]}),
    );
    assert!(e && msg.starts_with("not_found"), "{}", msg);
    let (e, msg) = f.tool(
        p,
        "log_reading_session",
        json!({"isbn": ISBN_A, "sessionDurationSec": 1, "page": [5, 2]}),
    );
    assert!(e && msg.starts_with("bad_request"), "{}", msg);
    let (e, msg) = f.tool(p, "add_book", json!({"isbn": "12345"}));
    assert!(e && msg.contains("Invalid"), "{}", msg);
    let (e, _) = f.tool(p, "delete_reading_log", json!({"id": "nope"}));
    assert!(e);
    let (e, msg) = f.tool(p, "update_reading_log", json!({}));
    assert!(e && msg.contains("id is required"));
    let (e, _) = f.tool(p, "export_data", json!({"format": "xml"}));
    assert!(e);
}

#[test]
fn tools_call_enforces_scopes_and_user_isolation() {
    let f = Fixture::new();
    let ro = token_user("alice", &["read"]);
    let (e, msg) = f.tool(&ro, "add_book", json!({"isbn": ISBN_A, "title": "x"}));
    assert!(e && msg.starts_with("insufficient_scope"), "{}", msg);
    let (e, msg) = f.tool(&ro, "export_data", json!({}));
    assert!(e && msg.contains("'export'"), "{}", msg);

    // alice の記録は bob のツール呼び出しから見えず、触れない
    f.tool_json(&f.full, "add_book", json!({"isbn": ISBN_A}));
    let log = f.tool_json(
        &f.full,
        "log_reading_session",
        json!({"isbn": ISBN_A, "sessionDurationSec": 1, "page": [1, 2]}),
    );
    let bob = token_user("bob", &["read", "write", "export"]);
    assert_eq!(
        f.tool_json(&bob, "list_reading_logs", json!({}))["items"],
        json!([])
    );
    assert_eq!(
        f.tool_json(&bob, "list_books", json!({}))["items"],
        json!([])
    );
    assert_eq!(
        f.tool_json(&bob, "export_data", json!({}))["readingLogs"],
        json!([])
    );
    let (e, _) = f.tool(&bob, "delete_reading_log", json!({"id": log["id"]}));
    assert!(e);
    assert_eq!(
        f.tool_json(&f.full, "list_reading_logs", json!({}))["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
}

#[test]
fn tools_call_protocol_errors() {
    let f = Fixture::new();
    let r = f.call(
        &f.full,
        json!(1),
        "tools/call",
        json!({"name": "no_such_tool"}),
    );
    assert_eq!(r["error"]["code"], -32602);
    let r = f.call(&f.full, json!(1), "tools/call", json!({}));
    assert_eq!(r["error"]["code"], -32602);
    let r = f.call(
        &f.full,
        json!(1),
        "tools/call",
        json!({"name": "get_stats", "arguments": [1]}),
    );
    assert_eq!(r["error"]["code"], -32602);
    // arguments 省略は {} として扱う
    let r = f.call(
        &f.full,
        json!(1),
        "tools/call",
        json!({"name": "get_stats"}),
    );
    assert_eq!(r["result"]["isError"], false);
}

#[test]
fn origin_and_version_checks() {
    assert!(origin_allowed(None, "bc.udama.net"));
    assert!(origin_allowed(Some("https://bc.udama.net"), "bc.udama.net"));
    assert!(origin_allowed(
        Some("http://localhost:1430"),
        "localhost:1430"
    ));
    assert!(!origin_allowed(
        Some("https://evil.example"),
        "bc.udama.net"
    ));
    assert!(!origin_allowed(
        Some("https://bc.udama.net.evil.example"),
        "bc.udama.net"
    ));
    assert!(!origin_allowed(
        Some("http://localhost:3000"),
        "localhost:1430"
    ));
    assert!(protocol_header_ok(None));
    assert!(protocol_header_ok(Some("2025-06-18")));
    assert!(!protocol_header_ok(Some("2099-01-01")));
}
