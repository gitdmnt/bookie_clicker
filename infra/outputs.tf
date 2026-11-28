output "url" {
  value = "https://${var.hostname}"
}

output "d1_database_id" {
  description = "wrangler.toml の database_id と一致するはず"
  value       = cloudflare_d1_database.bookie.id
}

output "oauth_authorized_javascript_origin" {
  description = "Google OAuth クライアントの承認済み JavaScript 生成元"
  value       = "https://${var.hostname}"
}

output "oauth_redirect_uri" {
  description = "Google OAuth クライアントの承認済みリダイレクト URI"
  value       = "https://${var.hostname}/auth/callback"
}

output "google_oauth_client_id" {
  value = var.google_oauth_client_id
}

output "covers_bucket_name" {
  description = "wrangler.toml の bucket_name と一致するはず"
  value       = cloudflare_r2_bucket.covers.name
}
