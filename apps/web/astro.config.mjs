// @ts-check
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

// Public pages are prerendered to static assets (no Worker CPU or request cost on
// the Free plan). Logged-in /app routes opt into on-demand rendering later.
export default defineConfig({
  site: "https://hara.example",
  output: "static",
  adapter: cloudflare(),
  i18n: { defaultLocale: "vi", locales: ["vi", "en"], routing: { prefixDefaultLocale: false } },
});
