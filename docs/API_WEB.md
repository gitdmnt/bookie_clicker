# api-web.ts — バックエンド API ラッパー仕様

`frontend/src/utils/api-web.ts` は Cloudflare Workers 上で動作する Web バックエンド（`apps/backend-web`）に対して HTTP リクエストを発行し、フロントエンドに統一されたインターフェースを提供するユーティリティモジュールです。

---

## ベース URL

```
VITE_API_BASE_URL（未設定の場合: 空文字 = 同一オリジンの相対パス `/api/...`）
```

フロントエンドと API は同じ Worker が同一オリジンで配信するため、通常は設定しない。CORS は使わない。

```
```

---

## 内部ヘルパー

| 関数                                | 説明                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `fetchWithCredentials(input, init)` | `credentials: "include"` を付与して `fetch` を呼び出す。Cookie ベースのセッション認証に対応する。                   |
| `handleResponse<T>(response)`       | レスポンスを検査し、エラー時は例外をスロー。204 / 空ボディは `undefined` を返す。それ以外は JSON をパースして返す。 |

---

## Book API

### `searchBooksByISBN(isbn: string): Promise<Book[]>`

- **エンドポイント**: `POST /api/books/search`
- **認証**: 必須（未認証は 401）。検索結果を共有の `books_master` に書き込むため。
- **概要**: ISBN または ISDN（ISDN 接頭辞と数字以外を除去）でバックエンド経由の書籍検索を行う。  
  `createdAt` を `Temporal.PlainDateTime` に変換して返す。
- **エラー時**: 空配列を返す（例外はコンソールに出力）。

### `scanBarcodeISBN(_imageData: string): Promise<Book[]>`

- **概要**: Web 版では**未実装**。呼び出すと常に例外をスローする。

### `addBook(book: Book): Promise<void>`

- **エンドポイント**: `POST /api/books`
- **概要**: 書籍をユーザーの本棚に追加する。

### `selectBooks(query: Query): Promise<Book[]>`

- **エンドポイント**: `GET /api/books?isbn=<isbn>`
- **概要**: クエリ条件（ISBN）に合致する書籍一覧を取得する。

### `deleteBooks(query: Query): Promise<void>`

- **エンドポイント**: `DELETE /api/books?isbn=<isbn>`
- **概要**: ISBN に合致する、ログインユーザー自身の所持記録を削除する。
- **ISBN 必須**: `isbn` が無い、または不正な場合は 400（条件省略による全件削除は行わない）。

---

## Reading Log API

### `addReadingLog(readingLog: ReadingLog): Promise<void>`

- **エンドポイント**: `POST /api/reading-logs`
- **概要**: 読書ログを追加する。

### `selectReadingLogs(query: Query): Promise<ReadingLog[]>`

- **エンドポイント**: `GET /api/reading-logs?isbn=<isbn>&id=<id>`
- **概要**: クエリ条件（ISBN / ID）に合致する読書ログ一覧を取得する。  
  `createdAt` を `Temporal.PlainDateTime` に変換して返す。

### `deleteReadingLogs(query: Query): Promise<void>`

- **エンドポイント**: `DELETE /api/reading-logs?id=<id>`
- **概要**: ID に合致する、ログインユーザー自身の読書ログを削除する。他人のログは削除されない。
- **ID 必須**: `id` が無い、または空の場合は 400（条件省略による全件削除は行わない）。

---

## Lap API

### `addLaps(readingLog: ReadingLog, laps: Lap[]): Promise<void>`

- **エンドポイント**: `POST /api/laps`
- **ボディ**: `{ readingLog, laps }`
- **概要**: 読書ログと紐づくラップ一覧を 1 回の D1 batch で一括追加する。
  `readingLog.id` を指定した場合、そのログの持ち主がログインユーザーでなければ 404。
  ID が無い場合は読書ログも新規作成する（ユーザーが所持していない本なら 404）。

### `selectLaps(readingLog: ReadingLog): Promise<Lap[]>`

- **エンドポイント**: `GET /api/laps?reading_log_id=<id>`
- **概要**: 指定した読書ログに紐づくラップ一覧を取得する。他人の読書ログの場合は空配列を返す。  
  `createdAt` が存在する場合は `Temporal.PlainDateTime` に変換して返す。

### `deleteLap(id: string): Promise<void>`

- **エンドポイント**: `DELETE /api/laps/:id`
- **概要**: 指定した ID のラップを削除する。持ち主がログインユーザーのラップだけが対象で、他人のラップは削除されない（200 を返すが何も消えない）。

---

## 共通のエラーレスポンス

| ステータス | 条件                                                                 |
| ---------- | -------------------------------------------------------------------- |
| 400        | 必須パラメータの欠落（`DELETE` の `isbn` / `id`、`reading_log_id` 等）や不正な ISBN |
| 401        | セッショントークンが無い、不明、期限切れ                             |
| 404        | 対象が存在しない、またはログインユーザーのものではない               |
| 409        | 一意制約違反（すでに所持している本の追加など）                       |
| 500        | その他のサーバーエラー                                               |

---

## Export API

### `exportDatabase(): Promise<string>`

- **エンドポイント**: `GET /api/export`
- **概要**: データベース全体をエクスポートし、Base64 等のデータ文字列として返す。

---

## API Token Management

設定ページ（`frontend/src/pages/settings`）が使う。外部ツール向けの API トークンを発行、一覧、失効する。ログインセッションだけが使える（API トークンでは 401）。トークンの使い方は [API_V1.md](API_V1.md) と [MCP.md](MCP.md) を参照。

### `listApiTokens(): Promise<ApiTokenInfo[]>`

- **エンドポイント**: `GET /api/tokens`
- **概要**: 失効していないトークンを新しい順に返す。レスポンスは `{ "items": [...] }`。平文は含まない。

### `createApiToken(input: NewApiTokenInput): Promise<IssuedApiToken>`

- **エンドポイント**: `POST /api/tokens`
- **リクエスト**: `{ "name": string, "scopes": ("read" | "write" | "export")[], "expiresInDays"?: number }`
- **概要**: トークンを発行する。`token`（平文）はこのレスポンスにだけ含まれ、再取得できない。D1 には SHA-256 のハッシュだけを保存する。有効なトークンは 1 ユーザー 20 個まで（超えると 409）。

### `revokeApiToken(id: string): Promise<void>`

- **エンドポイント**: `DELETE /api/tokens/:id`
- **概要**: トークンを失効する。失効したトークンは以後 401 になる。他人のトークンや失効済みのトークンは 404。

### `apiErrorMessage(error: unknown): string`

- **概要**: `/api/tokens` と `/api/v1` のエラー本文 `{ "error": { "code", "message" } }` から `message` を取り出す。JSON でなければ本文をそのまま返す。

---

## Timer API

タイマー機能はバックエンドとローカル（`localStorage`）の**ハイブリッド状態管理**を採用しています。

### ローカル状態（`TimerLocalState`）

`localStorage` に `lapnote-timer-state` キーで保存され、以下のフィールドを持ちます。

| フィールド            | 型               | 説明                                             |
| --------------------- | ---------------- | ------------------------------------------------ |
| `sessionId`           | `string \| null` | バックエンドが発行するセッション ID              |
| `serverStartTime`     | `string \| null` | バックエンドが返す開始時刻（ISO 8601）           |
| `localStartTimestamp` | `number \| null` | 直近のスタート時点の `Date.now()`                |
| `accumulatedMs`       | `number`         | 過去の start/stop サイクルで蓄積された経過ミリ秒 |
| `isRunning`           | `boolean`        | 現在タイマーが動作中かどうか                     |
| `laps`                | `Lap[]`          | 未保存のラップ一覧                               |

### `startTimer(): Promise<void>`

- **概要**: タイマーを開始・再開する。
  - 実行中かつセッション有 → 何もしない
  - 停止中かつセッション有 → `PATCH /api/timer/sessions/:id/resume` を呼び出して再開
  - セッション無 → `POST /api/timer/sessions` で新規セッション作成後にティックループ開始
  - サーバは resume 時に停止していた時間を `paused_ms` に加算する。`GET /api/timer/sessions/current` の `durationSec` と保存時の `sessionDurationSec` は停止時間を除いた読書時間で、`GET current` には `pausedMs` も含まれる。

### `stopTimer(): Promise<void>`

- **エンドポイント**: `PATCH /api/timer/sessions/:id/stop`
- **概要**: タイマーを停止する。経過時間を `accumulatedMs` に蓄積し、ローカル状態を更新してからバックエンドに通知する。

### `resetTimer(): Promise<void>`

- **エンドポイント**: `DELETE /api/timer/sessions`
- **概要**: タイマーをリセットする。バックエンドの未保存セッションを削除し、ローカル状態と表示をクリアする。

### `getTimer(): Promise<TimerTick>`

- **概要**: 現在の経過時間をローカル状態から計算して返す（API 呼び出しなし）。

### `getTimerLaps(): Promise<Lap[]>`

- **概要**: ローカル状態から未保存のラップ一覧を返す（API 呼び出しなし）。

### `timerLap(note: string, refPage: number): Promise<Lap>`

- **概要**: 現在の経過時間でラップを記録し、ローカル状態に追加して返す（API 呼び出しなし）。

### `onTimerTick(cb: (tick: TimerTick) => void): Promise<() => Promise<void>>`

- **エンドポイント（初期化時）**: `GET /api/timer/sessions/current`
- **概要**: タイマーのティック（200ms 間隔）コールバックを登録する。  
  初回呼び出し時にバックエンドから現在セッションを取得し、ローカル状態と同期する。  
  タイマーが動作中であればティックループを起動し、即座に初回ティックを発火する。  
  返り値は登録解除関数（呼び出すとコールバックとループを停止）。

### `saveTimerSession(isbn, firstPage, lastPage, rating, laps): Promise<TimerSessionSaveResponse>`

- **エンドポイント**: `POST /api/timer/sessions/:id/save`
- **ボディ**:
  ```json
  {
    "isbn": 1234567890123,
    "firstPage": 1,
    "lastPage": 50,
    "rating": 4,
    "laps": [{ "elapsedMs": 300000, "note": "メモ", "refPage": 25 }]
  }
  ```
- **概要**: 現在のタイマーセッションに読書情報とラップを紐づけて保存する。  
  保存成功後、ローカル状態をクリアしてタイマー表示をリセットする。
- **戻り値**: `{ readingLogId: string, sessionDurationSec: number }`

---

## 型一覧

| 型名                       | 説明                                                           |
| -------------------------- | -------------------------------------------------------------- |
| `Book`                     | 書籍情報（ISBN、タイトル、著者、ページ数など）                 |
| `ReadingLog`               | 読書ログ（ISBN、セッション時間、ページ範囲、評価など）         |
| `Lap`                      | ラップ（経過ミリ秒、メモ、参照ページ）                         |
| `Query`                    | 検索クエリ（ISBN / ID）                                        |
| `ApiTokenInfo`             | API トークンの表示用情報（名前、接頭辞、スコープ、作成、最終利用、期限） |
| `IssuedApiToken`           | 発行直後のレスポンス。`ApiTokenInfo` に平文の `token` が付く   |
| `TimerTick`                | タイマー表示用データ（経過時間、時/分/秒、動作状態）           |
| `TimerSessionResponse`     | バックエンドが返すセッション情報（ID、開始時刻、動作状態など） |
| `TimerSessionSaveResponse` | セッション保存後のレスポンス（読書ログ ID、セッション時間）    |

