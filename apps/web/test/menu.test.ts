import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildMenu, dishTitle, readMenuForm, shoppingLines, targetsFromQuery } from "../src/lib/menu";

const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

describe("weekly menu page logic", () => {
  it("reads targets, conditions and cook-once from the form", () => {
    const r = readMenuForm(form([["kcal", "2000"], ["protein", "140,5"], ["condition", "gout"], ["condition", "bogus"], ["cookOnce", "on"]]));
    expect(r).toEqual({ kcal: 2000, protein: 140.5, conditions: ["gout"], cookOnce: true });
  });

  it("builds a week from the library", () => {
    const r = buildMenu({ kcal: 2000, protein: 140, conditions: [], cookOnce: true }, 42);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.menu.days).toHaveLength(7);
    const first = r.menu.days[0]!.meals[0]!.items[0]!;
    expect(dishTitle(first.dishId)).not.toBe(first.dishId);
  });

  it("rejects targets out of range", () => {
    expect(buildMenu({ kcal: 800, protein: 100, conditions: [], cookOnce: true }, 1)).toEqual({ ok: false, error: "invalid_input" });
    expect(buildMenu({ kcal: 2000, protein: Number.NaN, conditions: [], cookOnce: true }, 1)).toEqual({ ok: false, error: "invalid_input" });
  });

  it("lists ingredient grams for the servings to cook", () => {
    const one = shoppingLines("pho_ga", 1);
    const two = shoppingLines("pho_ga", 2);
    expect(one.length).toBeGreaterThan(0);
    expect(two[0]!.grams).toBeGreaterThan(one[0]!.grams);
  });

  it("takes targets from the calculator link and ignores bad values", () => {
    expect(targetsFromQuery("?kcal=2150&protein=150")).toEqual({ kcal: 2150, protein: 150 });
    expect(targetsFromQuery("?kcal=99999&protein=abc")).toEqual({});
  });

  it("keeps health conditions on the device: the page sends and stores nothing", () => {
    const page = readFileSync(fileURLToPath(new URL("../src/pages/app/tuan.astro", import.meta.url)), "utf8");
    const lib = readFileSync(fileURLToPath(new URL("../src/lib/menu.ts", import.meta.url)), "utf8");
    expect(page).toContain(`import Base from "../../layouts/Base.astro"`);
    for (const src of [page, lib]) expect(src).not.toMatch(/fetch\(|localStorage|sessionStorage|sendBeacon|XMLHttpRequest/);
  });
});
