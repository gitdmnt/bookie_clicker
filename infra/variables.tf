variable "cloudflare_account_id" {
  description = "Cloudflare アカウント ID (lumpoler@gmail.com)"
  type        = string
  default     = "b1b0eb0fb45095ab625360cacafbd3e9"
}

variable "cloudflare_zone_name" {
  description = "カスタムドメインを置く Cloudflare ゾーン"
  type        = string
  default     = "udama.net"
}

variable "hostname" {
  description = "公開ホスト名"
  type        = string
  default     = "bc.udama.net"
}

variable "worker_name" {
  description = "Worker 名。apps/backend-web/wrangler.toml の name と一致させる"
  type        = string
  default     = "bookie-clicker"
}

variable "d1_database_name" {
  description = "既存 D1 の名前 (import 対象)"
  type        = string
  default     = "bookie"
}

variable "gcp_project_id" {
  description = "既存 GCP プロジェクト ID (owner: 本人の Google アカウント, number 728573759808)"
  type        = string
  default     = "bookie-clicker-udama"
}

variable "gcp_services" {
  description = "有効化して Terraform 管理にする GCP API。import 前に gcloud services list --enabled で実状に合わせる"
  type        = set(string)
  default = [
    "serviceusage.googleapis.com",
  ]
}

variable "google_oauth_client_id" {
  description = "手動作成した OAuth クライアント (ウェブアプリ) の ID。公開情報。wrangler.toml の GOOGLE_CLIENT_ID と frontend の VITE_GOOGLE_CLIENT_ID に使う"
  type        = string
  default     = "728573759808-6ov3vi1oej38p6v5p50lki4q4fpjpnd0.apps.googleusercontent.com"
}

variable "covers_bucket_name" {
  description = "表紙画像の R2 バケット名。apps/backend-web/wrangler.toml の bucket_name と一致させる"
  type        = string
  default     = "bookie-clicker-covers"
}
