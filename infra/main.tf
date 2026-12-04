resource "cloudflare_d1_database" "metadata" {
  account_id = var.account_id
  name       = "photography"
}

resource "cloudflare_r2_bucket" "media" {
  account_id = var.account_id
  name       = "photography-media"
  location   = "WNAM"
}

resource "cloudflare_r2_bucket" "inbox" {
  account_id = var.account_id
  name       = var.inbox_bucket_name
  location   = "WNAM"
}

resource "cloudflare_queue" "photo_ingest" {
  account_id = var.account_id
  queue_name = "${var.project_name}-photo-ingest"
  settings = {
    message_retention_period = 86400
  }
}

resource "cloudflare_queue" "photo_ingest_dead_letter" {
  account_id = var.account_id
  queue_name = "${var.project_name}-photo-ingest-dead-letter"
  settings = {
    message_retention_period = 86400
  }
}

# Narrow token used by the site and the ingest worker to purge cached pages and
# media after content changes. It can only purge cache on this one zone.
resource "cloudflare_account_token" "cache_purge" {
  account_id = var.account_id
  name       = "${var.project_name} cache purge"
  policies = [{
    effect            = "allow"
    permission_groups = [{ id = var.cache_purge_permission_group_id }]
    resources         = jsonencode({ "com.cloudflare.api.account.zone.${var.zone_id}" = "*" })
  }]
}

resource "cloudflare_workers_script" "photo_ingest" {
  account_id          = var.account_id
  script_name         = "${var.project_name}-photo-ingest"
  main_module         = "index.js"
  content_file        = "${path.module}/ingest-worker.js"
  content_sha256      = filesha256("${path.module}/ingest-worker.js")
  compatibility_date  = "2026-12-01"
  compatibility_flags = ["nodejs_compat"]
  # Workers Logs (free tier). Defaults are spelled out so plans stay clean.
  observability = {
    enabled            = true
    head_sampling_rate = 1
    logs               = { enabled = true, head_sampling_rate = 1, invocation_logs = true, persist = true }
    traces             = { enabled = false, head_sampling_rate = 1, persist = true }
  }
  bindings = [
    { name = "DB", type = "d1", database_id = cloudflare_d1_database.metadata.id },
    { name = "INBOX", type = "r2_bucket", bucket_name = cloudflare_r2_bucket.inbox.name },
    { name = "MEDIA", type = "r2_bucket", bucket_name = cloudflare_r2_bucket.media.name },
    { name = "IMAGES", type = "images" },
    { name = "SITE_HOST", type = "plain_text", text = var.site_domain },
    { name = "MEDIA_HOST", type = "plain_text", text = var.media_domain },
    { name = "CF_ZONE_ID", type = "plain_text", text = var.zone_id },
    { name = "CF_PURGE_TOKEN", type = "secret_text", text = cloudflare_account_token.cache_purge.value },
  ]
}

resource "cloudflare_queue_consumer" "photo_ingest" {
  account_id        = var.account_id
  queue_id          = cloudflare_queue.photo_ingest.id
  script_name       = cloudflare_workers_script.photo_ingest.script_name
  type              = "worker"
  dead_letter_queue = cloudflare_queue.photo_ingest_dead_letter.queue_name
  settings = {
    batch_size       = 1
    max_concurrency  = 1
    max_retries      = 3
    retry_delay      = 30
    max_wait_time_ms = 1000
  }
}

# Uploads that exhaust their retries (e.g. the Worker crashed or ran out of memory)
# are marked failed in D1 so they show up under "Ingestion needs attention".
resource "cloudflare_queue_consumer" "photo_ingest_dead_letter" {
  account_id  = var.account_id
  queue_id    = cloudflare_queue.photo_ingest_dead_letter.id
  script_name = cloudflare_workers_script.photo_ingest.script_name
  type        = "worker"
  settings = {
    batch_size       = 10
    max_retries      = 2
    max_wait_time_ms = 5000
  }
}

resource "cloudflare_r2_bucket_event_notification" "photo_ingest" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.inbox.name
  queue_id    = cloudflare_queue.photo_ingest.id
  rules = [{
    actions     = ["PutObject", "CopyObject", "CompleteMultipartUpload", "DeleteObject", "LifecycleDeletion"]
    description = "Process new images and remove deleted source photos from the portfolio."
    prefix      = "incoming/"
  }]
}

# The Pages project's runtime config (bindings, vars, compatibility date) is owned by
# wrangler.jsonc and applied on every `npm run deploy`. Terraform only looks it up.
removed {
  from = cloudflare_pages_project.site
  lifecycle {
    destroy = false
  }
}

data "cloudflare_pages_project" "site" {
  account_id   = var.account_id
  project_name = var.project_name
}

resource "cloudflare_pages_domain" "site" {
  account_id   = var.account_id
  project_name = var.project_name
  name         = var.site_domain
  depends_on   = [cloudflare_dns_record.site]
}

resource "cloudflare_dns_record" "site" {
  zone_id = var.zone_id
  name    = trimsuffix(var.site_domain, ".${var.zone_name}")
  type    = "CNAME"
  content = data.cloudflare_pages_project.site.subdomain
  proxied = true
  ttl     = 1
}

resource "cloudflare_r2_custom_domain" "media" {
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.media.name
  domain      = var.media_domain
  zone_id     = var.zone_id
  enabled     = true
}

resource "cloudflare_zero_trust_access_application" "admin" {
  account_id           = var.account_id
  name                 = "${var.project_name} admin"
  domain               = "${var.site_domain}/admin*"
  type                 = "self_hosted"
  session_duration     = "24h"
  app_launcher_visible = false
  destinations = [
    { type = "public", uri = "${var.site_domain}/admin*" },
    { type = "public", uri = "${var.site_domain}/api/admin*" }
  ]
  policies = [{
    name       = "Portfolio administrators"
    decision   = "allow"
    precedence = 1
    include    = [for email in var.admin_emails : { email = { email = email } }]
  }]
}

# Edge cache misses fetch from an upper-tier Cloudflare data center instead of R2/Pages.
resource "cloudflare_tiered_cache" "smart" {
  zone_id = var.zone_id
  value   = "on"
}

resource "cloudflare_ruleset" "media_cache" {
  zone_id     = var.zone_id
  name        = "Portfolio media cache protection"
  description = "Cache immutable portfolio derivatives and collapse query-string cache busting."
  kind        = "zone"
  phase       = "http_request_cache_settings"

  rules = [{
    ref         = "cache_portfolio_media"
    description = "Cache content-hashed photo derivatives at the edge for 30 days; the ingest worker purges removed photos."
    expression  = "http.host eq \"${var.media_domain}\" and starts_with(http.request.uri.path, \"/photos/\")"
    action      = "set_cache_settings"
    action_parameters = {
      cache = true
      cache_key = {
        custom_key = {
          query_string = {
            exclude = { all = true }
          }
        }
      }
      edge_ttl = {
        mode    = "override_origin"
        default = 2592000
      }
      browser_ttl = { mode = "respect_origin" }
    }
    }, {
    ref         = "cache_public_pages"
    description = "Cache rendered public pages until purged; the site sends s-maxage and purges on content changes."
    expression  = "http.host eq \"${var.site_domain}\" and (http.request.uri.path eq \"/\" or starts_with(http.request.uri.path, \"/series/\"))"
    action      = "set_cache_settings"
    action_parameters = {
      cache = true
      cache_key = {
        custom_key = {
          query_string = {
            exclude = { all = true }
          }
        }
      }
      edge_ttl    = { mode = "respect_origin" }
      browser_ttl = { mode = "respect_origin" }
    }
  }]
}

resource "cloudflare_ruleset" "public_rate_limit" {
  zone_id     = var.zone_id
  name        = "Portfolio public traffic rate limit"
  description = "Slow down high-rate scraping of rendered pages and media."
  kind        = "zone"
  phase       = "http_ratelimit"

  rules = [{
    ref         = "rate_limit_public_portfolio_paths"
    description = "Block bursts above 300 public content requests per IP per 10 seconds."
    expression  = "http.request.uri.path eq \"/\" or starts_with(http.request.uri.path, \"/series/\") or starts_with(http.request.uri.path, \"/photos/\")"
    action      = "block"
    ratelimit = {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 10
      requests_per_period = 300
      mitigation_timeout  = 10
    }
  }]
}
