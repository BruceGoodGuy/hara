// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

// Public pages are prerendered to static assets (no Worker CPU or request cost on
// the Free plan). Logged-in /app routes opt into on-demand rendering later.
export default defineConfig({
  site: "https://hara.example",
  output: "static",
  adapter: cloudflare(),
  // Never inline scripts: the CSP allows scripts from our own origin only (public/_headers).
  vite: { build: { assetsInlineLimit: 0 } },
  i18n: { defaultLocale: "vi", locales: ["vi", "en"], routing: { prefixDefaultLocale: false } },
});
