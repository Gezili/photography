import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  output: "server",
  // Images are pre-generated WebP derivatives served from R2; Astro's image pipeline is unused.
  adapter: cloudflare({ imageService: "passthrough" }),
  // Sessions are unused; the null driver stops the adapter from requiring a KV namespace.
  session: { driver: "null" },
  vite: { plugins: [tailwindcss()] },
});
