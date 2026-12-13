import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "../src/i18n/en.json";
import vi from "../src/i18n/vi.json";

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const sources = [
  "src/layouts/Base.astro",
  "src/styles/global.css",
  ...readdirSync(at("src/pages")).filter((f) => f.endsWith(".astro")).map((f) => `src/pages/${f}`),
];

describe("design", () => {
  it("loads no fonts or styles from other origins (CSP default-src 'self')", () => {
    for (const f of sources) {
      const s = readFileSync(at(f), "utf8");
      expect(s, f).not.toMatch(/fonts\.(googleapis|gstatic)\.com|@import\s+url\(\s*["']?https?:/);
      expect(s, f).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:/);
    }
  });

  it("sections that sit on .wrap keep its side padding on phones", () => {
    const css = readFileSync(at("src/styles/global.css"), "utf8");
    for (const sel of [".hero", ".sec"]) {
      const rules = css.match(new RegExp(`\\${sel} \\{[^}]*\\}`, "g")) ?? [];
      for (const r of rules) expect(r, sel).not.toMatch(/(^|[;{\s])padding:/);
    }
  });

  it("vi and en have the same message keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
  });
});
