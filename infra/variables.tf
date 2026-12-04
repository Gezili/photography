variable "cloudflare_api_token" {
  type      = string
  sensitive = true
}

variable "account_id" { type = string }
variable "zone_id" { type = string }
variable "zone_name" { type = string }
variable "site_domain" { type = string }
variable "media_domain" { type = string }

variable "access_team_domain" {
  type        = string
  description = "Cloudflare Access team hostname, e.g. team.cloudflareaccess.com"
}
variable "admin_emails" {
  type = list(string)
  validation {
    condition     = length(var.admin_emails) > 0
    error_message = "Set at least one email address allowed to access the admin dashboard."
  }
}
variable "project_name" {
  type    = string
  default = "photography-portfolio"
}

variable "cache_purge_permission_group_id" {
  type        = string
  description = "Cloudflare permission group ID for Zone > Cache Purge."
  default     = "e17beae8b8cb423a99b1730f21238bed"
}

variable "inbox_bucket_name" {
  type        = string
  description = "Private R2 bucket for original photo uploads."
  default     = "photography-inbox"
}
