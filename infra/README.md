# infra (Terraform)

## 役割分担

| 管理者 | 対象 |
| --- | --- |
| Terraform | Cloudflare D1 `bookie` (既存を import)、R2 バケット `bookie-clicker-covers` (表紙画像)、Worker の枠 `bookie-clicker`、カスタムドメイン bc.udama.net、GCP の API 有効化 |
| wrangler deploy | Worker のコード、Static Assets、bindings (D1、R2)、vars、secret |

デプロイ本体は wrangler 一本に決めた。理由は、Rust Worker のビルド (worker-build) と Static Assets のアップロードを wrangler がそのまま扱え、Terraform の `cloudflare_workers_script` で再現すると wasm と assets の扱いが重くなるため。

Terraform の Worker は `cloudflare_worker` (名前と設定の枠だけ) で、`lifecycle.ignore_changes` により wrangler が設定する項目は戻さない。bindings、vars、secret は Terraform に書かない。

DNS: Workers のカスタムドメイン (`cloudflare_workers_custom_domain`) が proxied な DNS レコードと証明書を自動で作る。`cloudflare_dns_record` は同名レコードと衝突するため置かない。bc.udama.net に手動で作ったレコードが既にあれば先に消す。

OAuth クライアントは Google 側に API がないので手動作成 (`docs/DEPLOY.md` の 1)。client id は変数 `google_oauth_client_id` (公開情報)、client secret は Terraform に渡さず `wrangler secret put GOOGLE_CLIENT_SECRET` で登録する。

## 認証

```bash
export CLOUDFLARE_API_TOKEN=...      # 下記の権限を持つトークン
gcloud auth application-default login   # 本人の Google アカウント でログイン
```

Cloudflare トークンの権限 (Account: lumpoler@gmail.com's Account, Zone: udama.net):

- Account / Workers Scripts: Edit
- Account / D1: Edit
- Account / Workers R2 Storage: Edit
- Zone / Workers Routes: Edit
- Zone / DNS: Edit
- Zone / Zone: Read

## 変数

| 変数 | 既定値 | 説明 |
| --- | --- | --- |
| `cloudflare_account_id` | b1b0eb0fb45095ab625360cacafbd3e9 | Cloudflare アカウント ID |
| `cloudflare_zone_name` | udama.net | ゾーン名 |
| `hostname` | bc.udama.net | 公開ホスト名 |
| `worker_name` | bookie-clicker | Worker 名 (wrangler.toml の name と一致) |
| `d1_database_name` | bookie | 既存 D1 の名前 |
| `gcp_project_id` | bookie-clicker-udama | GCP プロジェクト ID |
| `gcp_services` | serviceusage | 管理する GCP API の一覧 |
| `google_oauth_client_id` | 728573759808-...apps.googleusercontent.com | 手動作成した OAuth クライアント ID (出力用) |

既定値を変える場合は `terraform.tfvars` に書く (`.gitignore` 済み。`terraform.tfvars.example` を参照)。シークレットは変数にしない。

## 初回手順

```bash
cd infra
terraform init

# 1. 既存リソースを import
terraform import cloudflare_d1_database.bookie b1b0eb0fb45095ab625360cacafbd3e9/1d1fa696-695e-4b82-a77a-fdc359c17f81

# GCP: 実際に有効な API を確認し、gcp_services をそれに合わせてから import
gcloud services list --enabled --project bookie-clicker-udama
terraform import 'google_project_service.api["serviceusage.googleapis.com"]'       bookie-clicker-udama/serviceusage.googleapis.com
terraform import 'google_project_service.api["cloudresourcemanager.googleapis.com"]' bookie-clicker-udama/cloudresourcemanager.googleapis.com
terraform import 'google_project_service.api["iam.googleapis.com"]'                bookie-clicker-udama/iam.googleapis.com

# 2. plan で D1 と GCP が差分なし (または無害な差分) になることを確認
terraform plan

# 3. Worker の枠だけ先に作る
terraform apply -target=cloudflare_worker.app

# 4. Worker のコードを wrangler で入れる (docs/DEPLOY.md の 3 と 4)
(cd ../apps/backend-web && wrangler secret put GOOGLE_CLIENT_SECRET && wrangler deploy)

# 5. カスタムドメインを含めて全体を apply
terraform apply
```

`cloudflare_worker.app` が既に存在する場合は 3 の前に
`terraform import cloudflare_worker.app b1b0eb0fb45095ab625360cacafbd3e9/bookie-clicker` を実行する。

D1 は `prevent_destroy` を付けてあり、Terraform から消せない。

## 検証 (認証情報なしで可能)

```bash
terraform init -backend=false
terraform validate
```

## 注意

- state は既定でローカル (`terraform.tfstate`)。コミットしない (`.gitignore` 済み)。共有するなら backend を追加する
- このリポジトリの作業では `terraform apply` と本番デプロイは実行していない。`plan` は認証情報がないため未実行
- 旧 Pages `bookie-clicker` と旧 Worker `bookie-backend-web` は Terraform 管理外。廃止手順は `docs/DEPLOY.md` の 6
