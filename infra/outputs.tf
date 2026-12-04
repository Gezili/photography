output "d1_database_id" {
  value = cloudflare_d1_database.metadata.id
}

output "pages_url" {
  value = data.cloudflare_pages_project.site.subdomain
}

output "access_audience" {
  value = cloudflare_zero_trust_access_application.admin.aud
}

output "photo_inbox_bucket" {
  value       = cloudflare_r2_bucket.inbox.name
  description = "Private upload bucket. Put portfolio originals under incoming/."
}

output "cache_purge_token" {
  value       = cloudflare_account_token.cache_purge.value
  sensitive   = true
  description = "Set as the CF_PURGE_TOKEN Pages secret (see wrangler.jsonc)."
}
