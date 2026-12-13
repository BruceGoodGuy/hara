import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { conditionsFromMed, dishIngredientsEn, eatenTotals, headline, realRecipe, realWeek, weekShopping } from "../src/app/real-week";

describe("app real week", () => {
  it("builds seven days from the library and the same seed gives the same week", () => {
    const a = realWeek(2080, 128, 42);
    const b = realWeek(2080, 128, 42);
    expect(a?.days).toHaveLength(7);
    expect(a).toEqual(b);
    const within = a!.days.filter((d) => d.withinTarget).length;
    expect(within).toBeGreaterThanOrEqual(6);
    for (const d of a!.days) {
      expect(headline(d)?.title).toBeTruthy();
      for (const m of d.meals) for (const it of m.items) expect(it.title).not.toBe(it.id);
    }
  });

  it("cooks dinner once for the next day's lunch", () => {
    const w = realWeek(2080, 128, 7)!;
    const dinner = w.days[0]!.meals.find((m) => m.meal === "dinner")!.items;
    const lunch = w.days[1]!.meals.find((m) => m.meal === "lunch")!.items;
    expect(lunch.every((i) => i.leftover)).toBe(true);
    expect(lunch.map((i) => i.id)).toEqual(dinner.map((i) => i.id));
    expect(dinner.every((i) => (i.cookServings ?? 0) > i.portion)).toBe(true);
  });

  it("returns null for targets out of range", () => {
    expect(realWeek(500, 128, 1)).toBeNull();
    expect(realWeek(2000, 10, 1)).toBeNull();
    expect(realWeek(Number.NaN, 100, 1)).toBeNull();
  });

  it("maps the app's health keys to planner conditions and keeps flagged dishes out", () => {
    expect(conditionsFromMed(["bp", "dm", "gout", "preg", "bp"])).toEqual(["hypertension", "diabetes", "gout"]);
    const w = realWeek(2080, 128, 3, ["hypertension"])!;
    expect(w.avoided).toEqual(["hypertension"]);
  });

  it("scales a recipe and totals the week's shopping without counting leftovers twice", () => {
    const w = realWeek(2080, 128, 9)!;
    const first = w.days[0]!.meals[0]!.items[0]!;
    const one = realRecipe(first.id, 1)!;
    const two = realRecipe(first.id, 2)!;
    expect(one.lines.length).toBeGreaterThan(0);
    expect(two.lines[0]!.grams).toBeGreaterThanOrEqual(one.lines[0]!.grams * 2 - 5);
    expect(realRecipe("nope")).toBeNull();
    expect(dishIngredientsEn(first.id)?.length).toBe(one.lines.length);
    const shop = weekShopping(w);
    expect(shop.length).toBeGreaterThan(5);
    expect(shop.every((l) => l.grams > 0 && l.vi && l.en)).toBe(true);
    for (let i = 1; i < shop.length; i++) expect(shop[i - 1]!.grams).toBeGreaterThanOrEqual(shop[i]!.grams);
  });

  it("totals only the meals marked eaten", () => {
    const day = realWeek(2080, 128, 5)!.days[2]!;
    expect(eatenTotals(day, [])).toEqual({ k: 0, p: 0, c: 0, f: 0 });
    expect(eatenTotals(undefined, ["lunch"])).toEqual({ k: 0, p: 0, c: 0, f: 0 });
    const all = eatenTotals(day, day.meals.map((m) => m.meal));
    expect(Math.abs(all.k - day.kcal)).toBeLessThanOrEqual(1);
    expect(Math.abs(all.p - day.protein)).toBeLessThanOrEqual(1);
    const lunch = eatenTotals(day, ["lunch"]);
    expect(lunch.k).toBeGreaterThan(0);
    expect(lunch.k).toBeLessThan(all.k);
    expect(all.c).toBeGreaterThan(0);
    expect(all.f).toBeGreaterThan(0);
  });

  it("talks to no server and stores nothing", () => {
    const src = readFileSync(fileURLToPath(new URL("../src/app/real-week.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/fetch\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|https?:\/\//);
  });
});
