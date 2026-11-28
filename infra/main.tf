# 認証情報は環境変数で渡す (ファイルに書かない)
#   Cloudflare: CLOUDFLARE_API_TOKEN
#   GCP:        gcloud auth application-default login (本人の Google アカウント)
provider "cloudflare" {}

provider "google" {
  project               = var.gcp_project_id
  user_project_override = true
  billing_project       = var.gcp_project_id
}

data "cloudflare_zone" "main" {
  filter = {
    name    = var.cloudflare_zone_name
    account = { id = var.cloudflare_account_id }
  }
}

# 既存 D1。import して管理下に置く (スキーマとデータには触れない)
resource "cloudflare_d1_database" "bookie" {
  account_id = var.cloudflare_account_id
  name       = var.d1_database_name

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [primary_location_hint, read_replication, jurisdiction]
  }
}

# 手動登録した表紙画像の保存先。Worker からは wrangler.toml の binding COVERS で使う。
# 画像は Worker が /covers/* で配信するので、バケットは公開しない
resource "cloudflare_r2_bucket" "covers" {
  account_id = var.cloudflare_account_id
  name       = var.covers_bucket_name

  lifecycle {
    prevent_destroy = true
  }
}

# Worker の枠だけを作る。コード・assets・bindings・vars・secret は wrangler deploy が持つ
resource "cloudflare_worker" "app" {
  account_id = var.cloudflare_account_id
  name       = var.worker_name

  # wrangler deploy が設定する項目を Terraform が戻さないようにする
  lifecycle {
    ignore_changes = [observability, subdomain, tags, tail_consumers, logpush, previews_base_config]
  }
}

# bc.udama.net。Cloudflare が proxied な DNS レコードと証明書を自動で作る。
# そのため cloudflare_dns_record は書かない (同名レコードがあると衝突する)
resource "cloudflare_workers_custom_domain" "app" {
  account_id = var.cloudflare_account_id
  zone_id    = data.cloudflare_zone.main.zone_id
  hostname   = var.hostname
  service    = cloudflare_worker.app.name

  depends_on = [cloudflare_worker.app]
}

resource "google_project_service" "api" {
  for_each = var.gcp_services

  project            = var.gcp_project_id
  service            = each.value
  disable_on_destroy = false
}
