# MCP サーバ

Claude Code などの MCP クライアントから、読書記録の追加、取得、エクスポートを行うためのサーバです。Rust の Worker に自前で実装した Streamable HTTP の MCP エンドポイントで、REST API（[API_V1.md](API_V1.md)）と同じサービス層を呼びます。

## 接続先と認証

| 項目         | 値                                                                  |
| ------------ | ------------------------------------------------------------------- |
| URL          | `https://bc.udama.net/mcp`（`POST` のみ）                           |
| 認証         | `Authorization: Bearer <API トークン>`（`bkc_` で始まるトークン）   |
| トランスポート | Streamable HTTP。応答は常に JSON で、SSE は使わない               |

- トークンは Web UI の設定ページで発行します。使えるツールはトークンのスコープで決まります（`tools/list` は呼べるツールだけを返します）。
- ブラウザのログインセッションは `/mcp` では受け付けません。API トークンだけです。
- OAuth には対応していません。

### `/mcp` を Worker に届けるための設定

静的ファイル配信の設定（`apps/backend-web/wrangler.toml` の `run_worker_first`）には、現在 `/api/*` と `/health` だけが載っています。`/mcp` を Worker に届けるには、ここに `/mcp` を足す必要があります。

```toml
run_worker_first = ["/api/*", "/health", "/mcp"]
```

足すまでは、同じ処理を `https://bc.udama.net/api/v1/mcp` でも受けています。接続先の URL をこちらに読み替えれば、設定を変えずに使えます。

## Claude Code からの接続

```bash
claude mcp add --transport http bookie https://bc.udama.net/mcp \
  --header "Authorization: Bearer bkc_xxxxxxxxxxxxxxxx"
```

スコープを指定すると、自分だけ（`--scope user`）やプロジェクトで共有（`--scope project`）にできます。プロジェクトの `.mcp.json` に書くときは、トークンを直接書かず環境変数を参照させてください。

```json
{
  "mcpServers": {
    "bookie": {
      "type": "http",
      "url": "https://bc.udama.net/mcp",
      "headers": {"Authorization": "Bearer ${BOOKIE_TOKEN}"}
    }
  }
}
```

接続を確認するには、Claude Code で `/mcp` を実行するか、次のコマンドを使います。

```bash
claude mcp list
```

ローカルの `wrangler dev` に繋ぐときは URL を `http://localhost:1430/mcp` にします。

## 対応するプロトコル

| 項目                 | 内容                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------ |
| プロトコルバージョン | `2025-11-25`、`2025-06-18`、`2025-03-26`（`initialize` で始まる版）                        |
| メソッド             | `initialize`、`ping`、`tools/list`、`tools/call`                                           |
| 通知                 | 受け取って 202 を返す（`notifications/initialized` など）                                  |
| ケイパビリティ       | `tools`（`listChanged: false`）だけ                                                        |

- `initialize` でクライアントが求めた版に対応していれば、その版を返します。対応していなければ最新の `2025-11-25` を返します。
- サーバはセッションを持ちません。`Mcp-Session-Id` は発行せず、`initialize` なしでも `tools/list` と `tools/call` を呼べます。
- `GET /mcp` と `DELETE /mcp` は 405 です（サーバ起点のストリームを提供しません）。
- JSON-RPC のバッチ（配列）は受け付けません（`-32600`）。
- `Origin` ヘッダがあり、リクエスト先と別のホストなら 403 です（DNS rebinding 対策）。Claude Code のようなブラウザ以外のクライアントは `Origin` を送りません。`MCP-Protocol-Version` ヘッダがあり、対応外の版なら 400 です。
- 最新の公式仕様（`2026-07-28`）は `initialize` を持たない新しい方式です。この実装はまだ対応していません。Claude Code など、`initialize` を使う版を話すクライアントで使えます。

### エラーの扱い

| 状況                                         | 返し方                                                              |
| -------------------------------------------- | ------------------------------------------------------------------- |
| トークンが無い、不正、失効、期限切れ         | HTTP 401（JSON-RPC ではない）                                       |
| 本文が JSON でない                           | HTTP 400 と JSON-RPC `-32700`                                       |
| 不正なリクエスト、未知のメソッド、未知のツール | `-32600`、`-32601`、`-32602`                                        |
| ツールの実行に失敗（スコープ不足、検証エラー、対象なし） | 成功の応答で `isError: true` と理由のテキストを返す |

## ツール

引数と結果の形は REST API と同じです。結果は JSON を 1 つのテキストとして返します。

| ツール                | スコープ | 概要                                                                            |
| --------------------- | -------- | ------------------------------------------------------------------------------- |
| `search_books`        | read     | ISBN で NDL を検索する（本棚には追加しない）                                    |
| `add_book`            | write    | 本棚に本を追加する。`title` を省くと ISBN から書誌情報を補う                    |
| `list_books`          | read     | 本棚の一覧。`q` でタイトル、著者、出版社を検索。`limit`、`offset`               |
| `log_reading_session` | write    | 読書セッションを記録する。`isbn`、`sessionDurationSec`、`page`、任意で `createdAt`、`rating`、`laps` |
| `list_reading_logs`   | read     | 読書セッションの一覧（新しい順）。`isbn`、`limit`、`offset`                     |
| `update_reading_log`  | write    | 読書セッションの部分更新。`id` と変える項目。`rating` に `null` で評価を消す    |
| `delete_reading_log`  | write    | 読書セッションの削除（ラップも消える）。`id`                                    |
| `list_laps`           | read     | ラップの一覧。`readingLogId`                                                    |
| `add_laps`            | write    | 既存の読書セッションにラップを追加。`readingLogId`、`laps`                      |
| `get_stats`           | read     | 統計                                                                            |
| `export_data`         | export   | 全データ。`format` は `json`（既定）か `csv`                                    |

`delete_reading_log` には `destructiveHint`、読み取り専用のツールには `readOnlyHint` を付けています。クライアントによっては、実行前に確認が求められます。

## 動作確認の例（curl）

```bash
export TOKEN=bkc_...
H=(-H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json')

# initialize
curl -s https://bc.udama.net/mcp "${H[@]}" -d '{
  "jsonrpc": "2.0", "id": 1, "method": "initialize",
  "params": {"protocolVersion": "2025-06-18", "capabilities": {},
             "clientInfo": {"name": "curl", "version": "0"}}}'

# tools/list
curl -s https://bc.udama.net/mcp "${H[@]}" \
  -d '{"jsonrpc": "2.0", "id": 2, "method": "tools/list"}'

# tools/call
curl -s https://bc.udama.net/mcp "${H[@]}" -d '{
  "jsonrpc": "2.0", "id": 3, "method": "tools/call",
  "params": {"name": "get_stats", "arguments": {}}}'
```

## 実装の構成

- `apps/backend-web/src/handlers/mcp.rs`: HTTP の入口。Origin の検証、トークン認証、JSON の読み書き。
- `apps/backend-web/src/mcp.rs`: JSON-RPC の処理とツール定義。SQL は書かず、`Service` のメソッドを呼ぶだけです。
- `apps/backend-web/src/service/`: REST と MCP が共有するサービス層。メソッドの冒頭でスコープを確認し、SQL にはトークンの持ち主の `user_id` を渡します。
- `apps/backend-web/src/principal.rs`: 認証済みの呼び出し元（`Principal`）。認証に成功しないと作れないため、認証を通らずにサービス層を呼ぶ経路はありません。
