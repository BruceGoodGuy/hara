import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "../src/i18n/en.json";
import vi from "../src/i18n/vi.json";

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const sources = [
  "src/layouts/Base.astro",
  "src/styles/global.css",
  "src/styles/app.css",
  "src/app/hara-app.js",
  "src/pages/app/index.astro",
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

  it("top-bar buttons are scoped so the progress-bar .tb rule can't squash them", () => {
    const css = readFileSync(at("src/styles/app.css"), "utf8");
    expect(css).toMatch(/\.top \.tb\{[^}]*height:44px[^}]*overflow:visible/);
    expect(css).not.toMatch(/(^|\})\.tb\{[^}]*height:44px/);
  });

  it("on phones the page scrolls and the tab bar is fixed to the screen edge", () => {
    const css = readFileSync(at("src/styles/app.css"), "utf8");
    const phone = css.match(/@media \(max-width:979\.98px\)\{([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(phone).toMatch(/\.tabs,\.sheet\{position:fixed\}/);
    expect(phone).toMatch(/\.screen\{position:static;overflow:visible\}/);
    expect(phone).not.toMatch(/html,body\{[^}]*overflow:hidden/);
    expect(css).toMatch(/\.tabs\{position:absolute;[^}]*bottom:0/);
  });

  it("vi and en have the same message keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
  });

  it("the app page loads its renderer as a bundled module, never inline", () => {
    const page = readFileSync(at("src/pages/app/index.astro"), "utf8");
    expect(page).toMatch(/<script>\s*import "..\/..\/app\/bridge";\s*import "..\/..\/app\/hara-app.js";\s*<\/script>/);
    expect(page).not.toMatch(/is:inline|\son[a-z]+=/);
    for (const id of ["lbl", "blang", "btheme", "screen", "layer", "toast"]) expect(page).toContain(`id="${id}"`);
  });

  it("the app talks to no server and keeps only display settings in the browser", () => {
    const js = readFileSync(at("src/app/hara-app.js"), "utf8");
    expect(js).not.toMatch(/fetch\(|XMLHttpRequest|https?:\/\//);
    const saved = js.match(/localStorage\.setItem\('bm2',JSON\.stringify\(\{([^}]*)\}/);
    expect(saved?.[1].split(",").map((kv) => kv.split(":")[0]).sort()).toEqual(["fav", "lang", "nd", "nudge", "taste", "theme", "view"]);
  });
});
