// Purge the edge-cached site pages after a deploy, so cached HTML never points at
// asset files from a previous build. Runs as the last step of `npm run deploy`.
// Token: CF_PURGE_TOKEN env var (e.g. in CI), else the Terraform output.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, ""));
const { CF_ZONE_ID: zone, SITE_HOST: host } = config.vars;
const token = process.env.CF_PURGE_TOKEN
  ?? execFileSync("terraform", ["-chdir=infra", "output", "-raw", "cache_purge_token"], { encoding: "utf8" }).trim();

async function purge() {
  const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ hosts: [host] }),
  });
  if (!response.ok) {
    console.error(`Cache purge failed (${response.status}): ${await response.text()}`);
    process.exit(1);
  }
  console.log(`Purged cached pages for ${host}`);
}

await purge();
// Right after a deploy the edge can still reach the previous build for a few seconds and
// re-cache its HTML, so purge a second time once the new build has propagated.
if (process.argv.includes("--after-deploy")) {
  await new Promise((resolve) => setTimeout(resolve, 30_000));
  await purge();
}
