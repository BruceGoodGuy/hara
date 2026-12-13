import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));

describe("favicon", () => {
  it("is served from our own origin", () => {
    expect(existsSync(at("public/favicon.svg"))).toBe(true);
  });

  it.each(readdirSync(at("src/pages")).filter((f) => f.endsWith(".astro")))("%s links it", (page) => {
    expect(readFileSync(at(`src/pages/${page}`), "utf8")).toContain('<link rel="icon" href="/favicon.svg"');
  });
});
