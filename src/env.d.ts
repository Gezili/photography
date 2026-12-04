/// <reference types="astro/client" />

interface Env {
  DB: D1Database;
  PUBLIC_MEDIA_BASE_URL: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Hostname whose cached pages are purged after content changes, e.g. godzili.ca. */
  SITE_HOST?: string;
  CF_ZONE_ID?: string;
  /** Secret: API token limited to Zone > Cache Purge. */
  CF_PURGE_TOKEN?: string;
}

declare namespace App {
  interface Locals {
    runtime: { env: Env; ctx: ExecutionContext };
  }
}
