# REST API v1

外部のツールやスクリプトから、本、読書セッション、ラップ、統計を読み書きし、全データをエクスポートするための API です。パスは `/api/v1/` 配下にあり、既存の `/api/` 配下のパスとレスポンスは変わりません。

MCP サーバ（`POST /mcp`）も同じサービス層を呼びます。仕様は [MCP.md](MCP.md) を参照してください。

## 認証

`Authorization: Bearer <token>` を付けます。次の 2 種類を受け付けます。

| 種類         | 見分け方               | 権限                                     |
| ------------ | ---------------------- | ---------------------------------------- |
| API トークン | `bkc_` で始まる        | 発行時に選んだスコープだけ               |
| セッション   | それ以外（UUID の形）  | 全スコープ。ブラウザのログインで得る     |

### API トークンの発行と失効

Web UI の設定ページ（メニューの歯車）から発行、一覧、失効ができます。

- 平文のトークンは発行直後に 1 度だけ表示されます。D1 には SHA-256 のハッシュと、一覧で見分けるための先頭 8 文字だけを保存します。紛失したら失効して発行し直してください。
- 有効期間は 30 日、90 日、1 年、無期限から選びます。期限切れと失効済みのトークンは 401 になります。
- 有効なトークンは 1 ユーザーあたり 20 個までです。
- 発行、一覧、失効の API（`/api/tokens`）はログインセッションだけが使えます。漏れたトークンから別のトークンを作られないようにするためです。仕様は [API_WEB.md](API_WEB.md) にあります。

### スコープ

スコープは独立しています。`write` は `read` を含みません。

| スコープ | できること                                                              |
| -------- | ----------------------------------------------------------------------- |
| `read`   | 本の検索と一覧、読書セッションとラップの取得、統計                      |
| `write`  | 本の追加、読書セッションとラップの作成、更新、削除                      |
| `export` | `GET /api/v1/export`                                                    |

スコープが足りないリクエストは 403（`insufficient_scope`）です。

### 既存の `/api/` との関係

既存の `/api/` 配下のエンドポイントはこれまでどおりセッションだけで認証します。API トークンは `/api/v1/` と `/mcp` でだけ使えます。

## 共通の仕様

- リクエストとレスポンスは JSON（UTF-8）です。キーは camelCase です。
- 時刻は RFC 3339（例 `2026-03-01T10:00:00+09:00`）です。`Z` は `+00:00` に直して保存します。時間は秒（ラップだけミリ秒）です。
- ISBN は ISBN-10 でも ISBN-13 でも、文字列でも数値でも渡せます（ハイフン可）。ISDN（国際標準同人誌番号、278 か 279 で始まる 13 桁）も同じ項目に渡せます。`ISDN278-4-702901-97-8` のように ISDN 接頭辞とハイフンが付いていても構いません。チェックディジットは ISBN-13 と同じ規則で検証し、13 桁の数値として ISBN と同じ列に保存します。チェックディジットを検証し、ISBN-13 の数値として扱います。
- 一覧は `limit`（1 から 200、既定 50）と `offset`（既定 0）で区切り、`{"items": [...], "limit": 50, "offset": 0}` を返します。
- 他のユーザーのデータは存在しないものとして扱われます（一覧に出ず、個別の操作は 404）。

### エラー

```json
{"error": {"code": "not_found", "message": "Reading log not found"}}
```

| ステータス | `code`               | 条件                                                         |
| ---------- | -------------------- | ------------------------------------------------------------ |
| 400        | `bad_request`        | JSON、クエリ、値の検証に失敗（ISBN、評価 0 から 5、ページ順など） |
| 401        | `unauthorized`       | トークンが無い、不明、失効、期限切れ。`WWW-Authenticate: Bearer` が付く |
| 403        | `insufficient_scope` | スコープ不足                                                 |
| 404        | `not_found`          | 対象が無い、または他人のもの。本棚に無い本の記録作成も 404   |
| 409        | `conflict`           | すでに本棚にある本の追加、トークンの上限                     |
| 502        | `upstream_error`     | NDL への問い合わせ失敗                                       |
| 500        | `internal_error`     | 内部エラー。詳細は返さない                                   |

## エンドポイント

| メソッドとパス                            | スコープ | 概要                                   |
| ----------------------------------------- | -------- | -------------------------------------- |
| `GET /api/v1/me`                          | なし     | 認証の確認。持ち主、スコープ、認証の種類 |
| `GET /api/v1/books`                       | read     | 本棚の一覧                             |
| `POST /api/v1/books`                      | write    | 本棚に本を追加                         |
| `GET /api/v1/books/search?isbn=&q=`        | read     | 自前の書誌マスタと NDL を検索          |
| `GET /api/v1/reading-logs`                | read     | 読書セッションの一覧                   |
| `POST /api/v1/reading-logs`               | write    | 読書セッションの作成（ラップも同時に） |
| `GET /api/v1/reading-logs/:id`            | read     | 読書セッションの取得                   |
| `PATCH /api/v1/reading-logs/:id`          | write    | 読書セッションの部分更新               |
| `DELETE /api/v1/reading-logs/:id`         | write    | 読書セッションの削除（ラップも消える） |
| `GET /api/v1/reading-logs/:id/laps`       | read     | ラップの一覧                           |
| `POST /api/v1/reading-logs/:id/laps`      | write    | ラップの追加                           |
| `DELETE /api/v1/laps/:id`                 | write    | ラップの削除                           |
| `GET /api/v1/stats`                       | read     | 統計                                   |
| `GET /api/v1/export?format=json\|csv`     | export   | 全データのエクスポート                 |

削除は成功すると 204（本文なし）を返します。

### 本

`GET /api/v1/books?q=Rust&limit=20&offset=0`

`q` はタイトル、著者、出版社の部分一致です（大文字小文字は区別しません。`%` と `_` は普通の文字です）。新しく追加した順に返します。

```json
{
  "items": [
    {
      "isbn": 9784003101018,
      "title": "吾輩は猫である",
      "seriesTitle": "岩波文庫",
      "authors": ["夏目, 漱石, 1867-1916"],
      "publisher": "岩波書店",
      "year": 1990,
      "pageCount": 563,
      "imageUrl": "https://ndlsearch.ndl.go.jp/thumbnail/9784003101018.jpg",
      "ndc": "913.6",
      "addedAt": "2026-03-01T01:00:00.000+00:00",
      "status": null,
      "rating": null
    }
  ],
  "limit": 20,
  "offset": 0
}
```

`POST /api/v1/books`（201 で追加した本を返す）

```json
{"isbn": "9784003101018"}
```

`title` を省くと、共有の書誌マスタ、無ければ NDL の順で書誌情報を補います。NDL に無い本は `title`、`authors`、`publisher`、`year`、`pageCount`、`imageUrl`、`seriesTitle` を自分で渡せます。すでに本棚にある本は 409 です。

`GET /api/v1/books/search?isbn=9784003101018` は、自前の書誌マスタ（手入力の本を含む）の ISBN 一致と、NDL の検索結果を ISBN で重複排除して配列で返します。`q` を指定するとタイトル、シリーズ名、著者の部分一致で書誌マスタだけを引きます。`isbn` と `q` のどちらかが必要です。NDL が失敗しても書誌マスタの結果は返ります。本棚には追加しません。ISDN の場合は NDL を引かず、書誌マスタに無いときだけ isdn.jp の XML API（`https://isdn.jp/xml/{13 桁}`）から取得して書誌マスタに複製します（作品名、発行者をサークル名として著者と出版社に、発行日の年、単位がページのときのページ数、サンプル画像を表紙に使います）。isdn.jp が落ちている、404、XML が不正なときはエラーにせず、書誌マスタの結果だけを返します。ISDN には NDL の表紙確認も openBD の表紙探しも行いません。NDL の結果は共有の書誌マスタに保存し、既存行は空の項目だけ補います（検索 1 回で最大 20 件）。

### 読書セッション

形は既存の `ReadingLog` と同じです。

`POST /api/v1/reading-logs`（201 で作成したセッションを返す）

```json
{
  "isbn": 9784003101018,
  "createdAt": "2026-03-01T10:00:00+09:00",
  "sessionDurationSec": 1800,
  "page": [10, 40],
  "rating": 4,
  "laps": [
    {"elapsedMs": 60000, "note": "ここが面白い", "refPage": 12}
  ]
}
```

- `createdAt` を省くと現在時刻です。`rating` と `laps` は省けます。
- 本が本棚に無いと 404 です。先に `POST /api/v1/books` で追加してください。
- `sessionDurationSec` は 7 日（604800 秒）まで、ラップの `elapsedMs` も 7 日分までです。ラップは 1 回に 500 個までです。

`PATCH /api/v1/reading-logs/:id` は渡した項目だけを変えます。`isbn` は変えられません。`rating` に `null` を渡すと評価を消します。

```json
{"sessionDurationSec": 2000, "page": [10, 45], "rating": null}
```

`GET /api/v1/reading-logs?isbn=9784003101018&limit=50` は作成時刻の新しい順です。

### ラップ

`GET /api/v1/reading-logs/:id/laps` は `{"items": [{"id", "elapsedMs", "note", "refPage", "createdAt"}]}` を返します。

`POST /api/v1/reading-logs/:id/laps`（201）

```json
{"laps": [{"elapsedMs": 90000, "note": "メモ", "refPage": 20}]}
```

### 統計

`GET /api/v1/stats`

| キー                  | 意味                                                                   |
| --------------------- | ---------------------------------------------------------------------- |
| `books`               | 本棚の冊数                                                             |
| `sessions`            | 読書セッション数                                                       |
| `totalReadingSec`     | 合計読書時間（秒）                                                     |
| `totalPages`          | 各セッションの終了ページから開始ページを引いた値の合計                        |
| `averageSessionSec`   | 1 セッションの平均（秒）                                               |
| `longestSessionSec`   | 最長のセッション（秒）                                                 |
| `pagesPerHour`        | 1 時間あたりのページ数。読書時間が 0 なら `null`                       |
| `readingDays`         | 読書した日数。日付は各セッションを記録したときのオフセットで数える     |
| `currentStreakDays`   | 今日（UTC）または昨日まで続く連続日数                                  |
| `last7DaysSec`        | 直近 7 日の読書時間（秒）                                              |
| `last30DaysSec`       | 直近 30 日の読書時間（秒）                                             |

### エクスポート

`GET /api/v1/export?format=json`（既定）または `format=csv`。`Content-Disposition: attachment` 付きで返します。

JSON は次の形です。本、読書セッション、ラップのすべての項目を含みます。

```json
{
  "formatVersion": 1,
  "exportedAt": "2026-03-01T01:00:00.000+00:00",
  "books": [{"isbn": 9784003101018, "title": "…", "addedAt": "…", "status": null, "rating": null}],
  "readingLogs": [{"id": "…", "isbn": 9784003101018, "createdAt": "…", "sessionDurationSec": 1800, "page": [10, 40], "rating": 4}],
  "laps": [{"id": "…", "readingLogId": "…", "elapsedMs": 60000, "note": "…", "refPage": 12, "createdAt": "…"}]
}
```

`books` の `status` と `rating` は本棚の記録（user_books）の値です。現在の UI は設定しないので、通常は `null` です。

CSV は 1 ファイルに全データを入れます。ヘッダ行の後に、`record_type` が `book`、`log`、`lap` の行が順に並びます。RFC 4180 に従い、カンマ、引用符、改行を含む値は引用符で囲み、行末は CRLF です。BOM は付けません。Excel で開くときは UTF-8 を指定してください。

| 列                     | `book`              | `log`              | `lap`              |
| ---------------------- | ------------------- | ------------------ | ------------------ |
| `id`                   |                     | 読書セッション ID  | ラップ ID          |
| `parent_id`            |                     |                    | 読書セッション ID  |
| `isbn`                 | ○                   | ○                  |                    |
| `title`, `series_title`, `authors`, `publisher`, `year`, `page_count`, `image_url` | ○ |  |  |
| `added_at`, `status`   | ○                   |                    |                    |
| `rating`               | 本棚の記録の評価    | セッションの評価   |                    |
| `created_at`           |                     | ○                  | ○                  |
| `session_duration_sec`, `page_start`, `page_end` |  | ○            |                    |
| `elapsed_ms`, `note`, `ref_page` |           |                    | ○                  |

`authors` は JSON 配列の文字列（例 `["山田, 太郎","Smith"]`）です。値が無い列は空文字です。表計算ソフトで開くと、`=` や `+` で始まるタイトルやメモが数式として解釈されることがあります。信頼できない相手のデータを開くときは注意してください。

## 使用例

```bash
export BOOKIE=https://bc.udama.net
export TOKEN=bkc_...   # 設定ページで発行したトークン

# 認証の確認
curl -s $BOOKIE/api/v1/me -H "Authorization: Bearer $TOKEN"

# 本を追加して、読書セッションを記録する
curl -s $BOOKIE/api/v1/books -X POST -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"isbn": "9784003101018"}'
curl -s $BOOKIE/api/v1/reading-logs -X POST -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"isbn": 9784003101018, "sessionDurationSec": 1800, "page": [1, 30]}'

# 統計と CSV エクスポート (export スコープが必要)
curl -s $BOOKIE/api/v1/stats -H "Authorization: Bearer $TOKEN"
curl -s "$BOOKIE/api/v1/export?format=csv" -H "Authorization: Bearer $TOKEN" -o bookie.csv
```
