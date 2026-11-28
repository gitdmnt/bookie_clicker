//! MCP (Model Context Protocol) サーバ。Streamable HTTP の POST に対する JSON-RPC 2.0 処理。
//!
//! セッションを持たない (initialize の結果は状態に残さない) ので、`tools/list` や `tools/call` は
//! initialize 無しでも呼べる。SSE は使わず、すべて JSON で応答する。
//! ツールは REST v1 と同じ `Service` を呼ぶだけで、SQL は書かない。

use bookie_core::ports::HttpClient;
use serde::de::DeserializeOwned;
use serde_json::{json, Map, Value};

use crate::api_token::Scope;
use crate::db::exec::SqlExec;
use crate::service::{
    ExportFormat, ListBooksArgs, ListLogsArgs, NewBook, NewLap, NewReadingLog, ReadingLogPatch,
    SearchBooksArgs, Service, ServiceError,
};

/// 対応するプロトコルバージョン (新しい順)。いずれも initialize で始まる版。
pub const SUPPORTED_VERSIONS: [&str; 3] = ["2025-11-25", "2025-06-18", "2025-03-26"];

const PARSE_ERROR: i64 = -32700;
const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;

const INSTRUCTIONS: &str = "Bookie Clicker: 読書記録の管理。本は ISBN (ISBN のない本は add_book が返す内部 ID) で指定する。\
本を記録に使う前に add_book で本棚へ追加する。時刻は RFC 3339、時間は秒で渡す。";

// ================================================================
// JSON-RPC
// ================================================================

pub fn error_response(id: Value, code: i64, message: impl Into<String>) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message.into()}})
}

pub fn parse_error() -> Value {
    error_response(Value::Null, PARSE_ERROR, "Parse error")
}

fn ok_response(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

/// 1 つの JSON-RPC メッセージを処理する。通知とクライアントからの応答は `None` (HTTP 202)。
pub async fn handle_message<E: SqlExec, H: HttpClient>(
    svc: &Service<'_, E>,
    http: &H,
    msg: Value,
) -> Option<Value> {
    let Some(obj) = msg.as_object() else {
        return Some(error_response(
            Value::Null,
            INVALID_REQUEST,
            "Request must be a JSON object (batches are not supported)",
        ));
    };
    let id = obj.get("id").filter(|v| !v.is_null()).cloned();
    let Some(method) = obj.get("method").and_then(|m| m.as_str()) else {
        // method が無く result / error がある = クライアントからの応答。受け取るだけ。
        if obj.contains_key("result") || obj.contains_key("error") {
            return None;
        }
        return Some(error_response(
            id.unwrap_or(Value::Null),
            INVALID_REQUEST,
            "Missing method",
        ));
    };
    if obj.get("jsonrpc").and_then(|v| v.as_str()) != Some("2.0") {
        return Some(error_response(
            id.unwrap_or(Value::Null),
            INVALID_REQUEST,
            "jsonrpc must be \"2.0\"",
        ));
    }
    // id の無いメッセージは通知。応答しない。
    let id = id?;
    let params = obj.get("params").cloned().unwrap_or(Value::Null);

    let result = match method {
        "initialize" => initialize(&params),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({"tools": tool_list(svc)})),
        "tools/call" => call(svc, http, &params).await,
        _ => Err((METHOD_NOT_FOUND, format!("Method not found: {}", method))),
    };
    Some(match result {
        Ok(r) => ok_response(id, r),
        Err((code, message)) => error_response(id, code, message),
    })
}

type RpcResult = Result<Value, (i64, String)>;

fn initialize(params: &Value) -> RpcResult {
    let requested = params
        .get("protocolVersion")
        .and_then(|v| v.as_str())
        .ok_or((INVALID_PARAMS, "protocolVersion is required".to_string()))?;
    // 対応していない版を求められたら、こちらの最新版を返す (クライアントが判断する)
    let version = SUPPORTED_VERSIONS
        .iter()
        .find(|v| **v == requested)
        .unwrap_or(&SUPPORTED_VERSIONS[0]);
    Ok(json!({
        "protocolVersion": version,
        "capabilities": {"tools": {"listChanged": false}},
        "serverInfo": {"name": "bookie-clicker", "version": env!("CARGO_PKG_VERSION")},
        "instructions": INSTRUCTIONS,
    }))
}

// ================================================================
// Tools
// ================================================================

struct Tool {
    name: &'static str,
    description: &'static str,
    scope: Scope,
    read_only: bool,
    destructive: bool,
    schema: Value,
}

fn tools() -> Vec<Tool> {
    let isbn = json!({"type": ["string", "integer"], "description": "ISBN-10 または ISBN-13 (ハイフン可)"});
    let lap_schema = json!({
        "type": "object",
        "properties": {
            "elapsedMs": {"type": "integer", "minimum": 0, "description": "セッション開始からの経過ミリ秒"},
            "note": {"type": "string", "description": "メモ"},
            "refPage": {"type": "integer", "minimum": 0, "description": "メモが指すページ"},
            "createdAt": {"type": "string", "description": "RFC 3339。省略で現在時刻"}
        },
        "required": ["elapsedMs"]
    });
    let page_schema = json!({
        "type": "array", "items": {"type": "integer", "minimum": 0}, "minItems": 2, "maxItems": 2,
        "description": "[開始ページ, 終了ページ]"
    });
    let paging = json!({
        "limit": {"type": "integer", "minimum": 1, "maximum": 200, "description": "既定 50"},
        "offset": {"type": "integer", "minimum": 0}
    });
    let with_paging = |mut props: Map<String, Value>| -> Value {
        props.extend(paging.as_object().unwrap().clone());
        json!({"type": "object", "properties": props})
    };
    let obj = |v: Value| v.as_object().unwrap().clone();

    vec![
        Tool {
            name: "search_books",
            description: "書誌情報を検索する。自前の書誌マスタ (手入力の本を含む) を ISBN 一致と q (タイトル、シリーズ名、著者の部分一致) で引き、isbn があれば国立国会図書館 (NDL) の結果も足す (ISDN の場合は書誌マスタに無いときだけ isdn.jp から取得する)。isbn か q のどちらかが必要。本棚には追加しない。",
            scope: Scope::Read,
            read_only: true,
            destructive: false,
            schema: json!({"type": "object", "properties": {"isbn": isbn, "q": {"type": "string"}}}),
        },
        Tool {
            name: "add_book",
            description: "本を本棚に追加する。title を省くと ISBN から書誌情報を補う。ISBN のない本 (同人誌、古書など) は isbn を省いて title (と authors など) を渡す。返る isbn は内部 ID で、以後の記録でもそのまま使える。",
            scope: Scope::Write,
            read_only: false,
            destructive: false,
            schema: json!({
                "type": "object",
                "properties": {
                    "isbn": isbn,
                    "title": {"type": "string"},
                    "seriesTitle": {"type": "string"},
                    "authors": {"type": "array", "items": {"type": "string"}},
                    "publisher": {"type": "string"},
                    "year": {"type": "integer"},
                    "pageCount": {"type": "integer"},
                    "imageUrl": {"type": "string"}
                },
                "required": []
            }),
        },
        Tool {
            name: "list_books",
            description:
                "本棚の本を新しく追加した順に返す。q でタイトル、著者、出版社を部分一致検索できる。",
            scope: Scope::Read,
            read_only: true,
            destructive: false,
            schema: with_paging(obj(json!({"q": {"type": "string"}}))),
        },
        Tool {
            name: "log_reading_session",
            description: "読書セッションを記録する。本は先に add_book で本棚へ追加しておく。",
            scope: Scope::Write,
            read_only: false,
            destructive: false,
            schema: json!({
                "type": "object",
                "properties": {
                    "isbn": isbn,
                    "createdAt": {"type": "string", "description": "開始時刻 (RFC 3339)。省略で現在時刻"},
                    "sessionDurationSec": {"type": "integer", "minimum": 0, "description": "読書時間 (秒)"},
                    "page": page_schema,
                    "rating": {"type": "integer", "minimum": 0, "maximum": 5},
                    "laps": {"type": "array", "items": lap_schema}
                },
                "required": ["isbn", "sessionDurationSec", "page"]
            }),
        },
        Tool {
            name: "list_reading_logs",
            description: "読書セッションを新しい順に返す。isbn で本を絞れる。",
            scope: Scope::Read,
            read_only: true,
            destructive: false,
            schema: with_paging(obj(json!({"isbn": isbn}))),
        },
        Tool {
            name: "update_reading_log",
            description:
                "読書セッションを更新する。渡した項目だけが変わる。rating に null で評価を消す。",
            scope: Scope::Write,
            read_only: false,
            destructive: false,
            schema: json!({
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "createdAt": {"type": "string"},
                    "sessionDurationSec": {"type": "integer", "minimum": 0},
                    "page": page_schema,
                    "rating": {"type": ["integer", "null"], "minimum": 0, "maximum": 5}
                },
                "required": ["id"]
            }),
        },
        Tool {
            name: "delete_reading_log",
            description: "読書セッションを削除する。ラップも消える。元に戻せない。",
            scope: Scope::Write,
            read_only: false,
            destructive: true,
            schema: json!({"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}),
        },
        Tool {
            name: "list_laps",
            description: "読書セッションのラップ (メモ) を返す。",
            scope: Scope::Read,
            read_only: true,
            destructive: false,
            schema: json!({"type": "object", "properties": {"readingLogId": {"type": "string"}}, "required": ["readingLogId"]}),
        },
        Tool {
            name: "add_laps",
            description: "既存の読書セッションにラップ (メモ) を追加する。",
            scope: Scope::Write,
            read_only: false,
            destructive: false,
            schema: json!({
                "type": "object",
                "properties": {"readingLogId": {"type": "string"}, "laps": {"type": "array", "items": lap_schema}},
                "required": ["readingLogId", "laps"]
            }),
        },
        Tool {
            name: "get_stats",
            description: "読書統計 (冊数、セッション数、合計時間、連続日数など) を返す。",
            scope: Scope::Read,
            read_only: true,
            destructive: false,
            schema: json!({"type": "object", "properties": {}}),
        },
        Tool {
            name: "export_data",
            description: "全データ (本、読書セッション、ラップ) を JSON か CSV で返す。",
            scope: Scope::Export,
            read_only: true,
            destructive: false,
            schema: json!({
                "type": "object",
                "properties": {"format": {"type": "string", "enum": ["json", "csv"], "description": "既定 json"}}
            }),
        },
    ]
}

/// トークンが持つスコープで呼べるツールだけを返す
fn tool_list<E: SqlExec>(svc: &Service<'_, E>) -> Vec<Value> {
    tools()
        .into_iter()
        .filter(|t| svc.principal().has(t.scope))
        .map(|t| {
            json!({
                "name": t.name,
                "description": t.description,
                "inputSchema": t.schema,
                "annotations": {
                    "readOnlyHint": t.read_only,
                    "destructiveHint": t.destructive,
                    "openWorldHint": t.name == "search_books" || t.name == "add_book",
                },
            })
        })
        .collect()
}

async fn call<E: SqlExec, H: HttpClient>(
    svc: &Service<'_, E>,
    http: &H,
    params: &Value,
) -> RpcResult {
    let name = params
        .get("name")
        .and_then(|v| v.as_str())
        .ok_or((INVALID_PARAMS, "name is required".to_string()))?;
    if !tools().iter().any(|t| t.name == name) {
        return Err((INVALID_PARAMS, format!("Unknown tool: {}", name)));
    }
    let args = match params.get("arguments") {
        None | Some(Value::Null) => json!({}),
        Some(v) if v.is_object() => v.clone(),
        Some(_) => return Err((INVALID_PARAMS, "arguments must be an object".to_string())),
    };
    // ツール実行の失敗は JSON-RPC エラーではなく isError の結果で返す (LLM が読めるように)
    Ok(match run_tool(svc, http, name, args).await {
        Ok(text) => json!({"content": [{"type": "text", "text": text}], "isError": false}),
        Err(e) => {
            json!({"content": [{"type": "text", "text": format!("{}: {}", e.code(), e.message())}], "isError": true})
        }
    })
}

fn parse_args<T: DeserializeOwned>(args: Value) -> Result<T, ServiceError> {
    serde_json::from_value(args)
        .map_err(|e| ServiceError::BadRequest(format!("Invalid arguments: {}", e)))
}

fn text<T: serde::Serialize>(v: T) -> Result<String, ServiceError> {
    serde_json::to_string(&v).map_err(|e| ServiceError::Internal(e.to_string()))
}

fn take_string(args: &mut Value, key: &str) -> Result<String, ServiceError> {
    args.as_object_mut()
        .and_then(|o| o.remove(key))
        .and_then(|v| v.as_str().map(String::from))
        .ok_or_else(|| ServiceError::BadRequest(format!("{} is required", key)))
}

/// ツールを実行して、結果の JSON テキストを返す
async fn run_tool<E: SqlExec, H: HttpClient>(
    svc: &Service<'_, E>,
    http: &H,
    name: &str,
    mut args: Value,
) -> Result<String, ServiceError> {
    match name {
        "search_books" => text(
            svc.search_books(http, parse_args::<SearchBooksArgs>(args)?)
                .await?,
        ),
        "add_book" => text(svc.add_book(http, parse_args::<NewBook>(args)?).await?),
        "list_books" => text(svc.list_books(parse_args::<ListBooksArgs>(args)?).await?),
        "log_reading_session" => text(
            svc.create_reading_log(parse_args::<NewReadingLog>(args)?)
                .await?,
        ),
        "list_reading_logs" => text(
            svc.list_reading_logs(parse_args::<ListLogsArgs>(args)?)
                .await?,
        ),
        "update_reading_log" => {
            let id = take_string(&mut args, "id")?;
            text(
                svc.update_reading_log(&id, parse_args::<ReadingLogPatch>(args)?)
                    .await?,
            )
        }
        "delete_reading_log" => {
            let id = take_string(&mut args, "id")?;
            svc.delete_reading_log(&id).await?;
            text(json!({"deleted": id}))
        }
        "list_laps" => {
            let id = take_string(&mut args, "readingLogId")?;
            text(svc.list_laps(&id).await?)
        }
        "add_laps" => {
            let id = take_string(&mut args, "readingLogId")?;
            let laps = args
                .get_mut("laps")
                .map(Value::take)
                .ok_or_else(|| ServiceError::BadRequest("laps is required".to_string()))?;
            text(svc.add_laps(&id, parse_args::<Vec<NewLap>>(laps)?).await?)
        }
        "get_stats" => text(svc.get_stats().await?),
        "export_data" => {
            let format = match args.get("format").and_then(|v| v.as_str()) {
                None => ExportFormat::Json,
                Some(f) => ExportFormat::parse(f).ok_or_else(|| {
                    ServiceError::BadRequest("format must be json or csv".to_string())
                })?,
            };
            svc.export()
                .await?
                .render(format)
                .map_err(|e| ServiceError::Internal(e.to_string()))
        }
        other => Err(ServiceError::BadRequest(format!("Unknown tool: {}", other))),
    }
}

// ================================================================
// HTTP (Streamable HTTP) の補助
// ================================================================

/// DNS rebinding 対策。Origin ヘッダがあるときは、リクエスト先と同じホストのものだけ許す。
/// ブラウザ以外のクライアント (Claude Code など) は Origin を送らない。
pub fn origin_allowed(origin: Option<&str>, request_host: &str) -> bool {
    let Some(origin) = origin else {
        return true;
    };
    let authority = origin
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(origin)
        .split('/')
        .next()
        .unwrap_or("");
    authority.eq_ignore_ascii_case(request_host)
}

/// `MCP-Protocol-Version` ヘッダが付いていれば対応版か確認する
pub fn protocol_header_ok(header: Option<&str>) -> bool {
    header.is_none_or(|v| SUPPORTED_VERSIONS.contains(&v))
}

#[cfg(test)]
mod tests;
