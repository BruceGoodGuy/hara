import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = (p: string) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));

describe("legal pages linked from sign-in", () => {
  it.each(["dieu-khoan", "quyen-rieng-tu"])("%s has a page and a body", (slug) => {
    expect(existsSync(root(`pages/${slug}.astro`))).toBe(true);
    expect(readFileSync(root(`content/legal/${slug}.md`), "utf8").length).toBeGreaterThan(1000);
  });

  it("sign-in page links to both", () => {
    const signin = readFileSync(root("pages/dang-nhap.astro"), "utf8");
    expect(signin).toContain('href="/dieu-khoan"');
    expect(signin).toContain('href="/quyen-rieng-tu"');
  });
});
