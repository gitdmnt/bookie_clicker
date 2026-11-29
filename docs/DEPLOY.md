# デプロイ手順

## 構成

1 つの Rust Worker (`bookie-clicker`) が https://bc.udama.net で次を配信する。

- `/api/*`、`/health`、`/covers/*`: Worker (Rust, D1 binding `DB`、R2 binding `COVERS`)
- それ以外: Workers Static Assets が `frontend/dist` を返す。該当ファイルがなければ `index.html` を返す (SPA フォールバック)
- 同一オリジンなので CORS と `FRONTEND_ORIGINS` は不要。セッションは localStorage の Bearer トークン

分担:

| 対象 | 管理するもの |
| --- | --- |
| Terraform (`infra/`) | D1 `bookie` (import)、R2 バケット `bookie-clicker-covers`、Worker の枠、カスタムドメイン bc.udama.net (DNS と証明書も自動)、GCP の API 有効化 |
| wrangler (`apps/backend-web/wrangler.toml`) | Worker のコード、assets、D1 / R2 binding、vars、secret |

詳しくは `infra/README.md`。

---

## 前提

- Cloudflare アカウント lumpoler@gmail.com (account id `b1b0eb0fb45095ab625360cacafbd3e9`)、zone udama.net が同アカウントにある
- wrangler 4.x、Rust (wasm32-unknown-unknown ターゲット)、Node.js 20 以上、Terraform 1.5 以上
- `wrangler login` 済み

---

## 1. Google OAuth の準備 (ブラウザ手作業。API では作れない)

GCP プロジェクト `bookie-clicker-udama` (owner: 本人の Google アカウント) で行う。

### 1-1. OAuth 同意画面

1. https://console.cloud.google.com/ を 本人の Google アカウント で開く
2. 左上のプロジェクト選択をクリックし、`bookie-clicker-udama` を選んで「開く」
3. 左上の「≡」メニュー → 「API とサービス」 → 「OAuth 同意画面」をクリック
   (新 UI では「Google Auth Platform」と表示される。左メニューの「ブランディング」に当たる)
4. まだ設定していない場合は「開始」をクリック
5. 「アプリ名」に `Bookie Clicker`、「ユーザーサポートメール」に自分のアドレスを選び「次へ」
6. 「対象」で「外部」を選び「次へ」 (Workspace 組織内だけで使うなら「内部」)
7. 「連絡先情報」にメールアドレスを入れ「次へ」
8. 「ユーザー データに関するポリシー」に同意するチェックを入れ「続行」→「作成」
9. 左メニュー「対象」(旧 UI は「テストユーザー」) を開く。公開ステータスが「テスト」のままなら、「ADD USERS」(ユーザーを追加) で自分の Google アカウントを追加して「保存」
   (「アプリを公開」を押せば誰でもログインできるが、使うのは本人だけなので「テスト」のままでよい)
10. 左メニュー「データ アクセス」 (旧 UI は「スコープ」) → 「スコープを追加または削除」で `openid`、`.../auth/userinfo.email`、`.../auth/userinfo.profile` にチェックを入れ「更新」→「保存」

### 1-2. ウェブアプリ用 OAuth クライアント

1. 左メニュー「クライアント」 (旧 UI は「API とサービス」→「認証情報」) を開く
2. 「+ クライアントを作成」 (旧 UI は「+ 認証情報を作成」→「OAuth クライアント ID」) をクリック
3. 「アプリケーションの種類」で「ウェブ アプリケーション」を選ぶ
4. 「名前」に `bookie-clicker-web`
5. 「承認済みの JavaScript 生成元」の「+ URI を追加」をクリックし `https://bc.udama.net` を入力。ローカル用にもう一度「+ URI を追加」を押して `http://localhost:1430` を入力
6. 「承認済みのリダイレクト URI」の「+ URI を追加」をクリックし `https://bc.udama.net/auth/callback` を入力。もう一度追加して `http://localhost:1430/auth/callback` を入力
7. 「作成」をクリック
8. 表示された「クライアント ID」と「クライアント シークレット」を控える (シークレットはダイアログを閉じても、クライアントの詳細画面で再確認できる)
9. クライアント ID が現在の値 (`728573759808-...apps.googleusercontent.com`) と違う場合は、次を書き換える
   - `apps/backend-web/wrangler.toml` の `GOOGLE_CLIENT_ID`
   - `frontend/.env.production` の `VITE_GOOGLE_CLIENT_ID`
   - `infra/terraform.tfvars` の `google_oauth_client_id` (出力用)

クライアント ID は公開情報なのでコミットしてよい。クライアント シークレットは絶対にコミットしない。

---

## 2. インフラ (Terraform)

初回は `infra/README.md` の手順で D1 を import し、Worker の枠を作る。

```bash
cd infra
terraform init
# import は infra/README.md の「import コマンド」を実行
terraform apply -target=cloudflare_worker.app
```

---

## 3. シークレットと D1 スキーマ

```bash
cd apps/backend-web

# D1 スキーマ (CREATE TABLE IF NOT EXISTS なので既存データは壊れない)
wrangler d1 execute bookie --remote --file src/db/schema.sql

# Google のクライアント シークレット
wrangler secret put GOOGLE_CLIENT_SECRET
```

### 表紙画像の R2 バケット

手動で登録した表紙画像は R2 バケット `bookie-clicker-covers` (binding `COVERS`) に保存し、Worker が `/covers/{key}` で配信する。バケットは初回デプロイの前に作る。バケットが無いと `wrangler deploy` が失敗する。

```bash
wrangler r2 bucket create bookie-clicker-covers
```

Terraform で管理する場合は `terraform apply` が同じバケットを作る (`infra/main.tf` の `cloudflare_r2_bucket.covers`)。先に wrangler で作った場合は `terraform import cloudflare_r2_bucket.covers b1b0eb0fb45095ab625360cacafbd3e9/bookie-clicker-covers` で取り込む。

ローカル (`wrangler dev --local`) はローカルの R2 エミュレーションが使われるので、バケットの作成は要らない。

---

## 4. ビルドとデプロイ

```bash
# フロントエンド
cp frontend/.env.example frontend/.env.production   # VITE_GOOGLE_CLIENT_ID を記入
make frontend                                         # frontend/dist を生成

# Worker + assets をデプロイ (`cargo install worker-build@^0.7` と worker-build を自動実行)
cd apps/backend-web
wrangler deploy
```

`make deploy` で両方を続けて実行できる。

デプロイ後、カスタムドメインを張る。

```bash
cd infra
terraform apply
```

---

## 5. 確認

```bash
curl https://bc.udama.net/health          # → OK
curl -I https://bc.udama.net/some/spa/path  # → 200 text/html (index.html)
wrangler d1 execute bookie --remote --command "SELECT name FROM sqlite_master WHERE type='table';"
```

ブラウザで https://bc.udama.net を開き、Google ログインして書籍の一覧が出ることを確認する。

---

## 6. 旧構成の廃止 (新 Worker の検証後に手動で行う)

新 Worker で次を確認してから廃止する。

- ログイン、書籍一覧、タイマーの保存が既存データで動く
- D1 のデータが `bookie` のまま参照できている (D1 は新旧 Worker で同じものを共有しており、削除しない)

手順:

1. Google OAuth クライアントの承認済みリダイレクト URI から旧 `https://bookie-clicker.pages.dev/auth/callback` を削除する
2. Pages プロジェクト `bookie-clicker` を削除する: ダッシュボード → Workers & Pages → `bookie-clicker` → Settings → 一番下の「Delete project」。または `wrangler pages project delete bookie-clicker`
3. 旧 Worker `bookie-backend-web` を削除する: ダッシュボード → Workers & Pages → `bookie-backend-web` → Settings → 「Delete」。または `wrangler delete --name bookie-backend-web`。D1 binding はこの Worker の削除では消えない (D1 自体は残る)

D1 `bookie` は新 Worker が使っているので削除しない。

---

## ローカル開発

### 1 プロセス (本番と同じ構成)

```bash
make dev
```

`frontend/dist` をビルドし、`wrangler dev --local` が http://localhost:1430 でフロントと API を同一オリジンで配信する。初回は次を行う。

```bash
cp apps/backend-web/.dev.vars.example apps/backend-web/.dev.vars   # GOOGLE_CLIENT_SECRET を記入
cp frontend/.env.example frontend/.env.local                        # VITE_GOOGLE_CLIENT_ID を記入
```

`.dev.vars` は `GOOGLE_REDIRECT_URI` を `http://localhost:1430/auth/callback` に上書きする。`--local` の D1 はローカル SQLite なので、初回は `wrangler d1 execute bookie --local --file src/db/schema.sql` でスキーマを作る。

### HMR で画面を触る場合

```bash
cd apps/backend-web && wrangler dev --local --port 8787
cd frontend && bun run dev     # http://localhost:1430。/api は vite が 8787 へ中継する
```

### 書誌情報の管理

管理者のメールアドレスをカンマ区切りにして、`apps/backend-web` で `wrangler secret put ADMIN_EMAILS` を実行して登録する。未設定の場合は管理者はいない。
管理者としてログインするとナビゲーションに書誌情報管理が表示される。本を検索して選び、書誌情報や表紙を修正して保存する。
空にした項目は、後の外部取得で補完される場合がある。
