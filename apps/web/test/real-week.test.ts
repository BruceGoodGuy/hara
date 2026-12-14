import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { adjustedItem, conditionsFromMed, dishParts, dayTotals, dishIngredientsEn, eatenMeals, eatenTotals, fold, headline, libraryItem, restoreEaten, searchDishes, stillEaten, sumItems, realRecipe, realWeek, weekShopping, checkDay, previewRebalance, withOverride, shopGroup } from "../src/app/real-week";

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

  it("saves eaten meals with their dishes and restores only those still on the menu", () => {
    const w = realWeek(2080, 128, 5)!;
    const day = w.days[2]!;
    const saved = eatenMeals(day, ["lunch", "dinner"]);
    expect(saved.map((m) => m.meal)).toEqual(["lunch", "dinner"]);
    expect(saved[0]!.kcal).toBe(eatenTotals(day, ["lunch"]).k);
    expect(saved[0]!.dishIds.length).toBeGreaterThan(0);
    expect(stillEaten(day, saved)).toEqual(["lunch", "dinner"]);
    const other = realWeek(2080, 128, 6)!.days[2]!;
    const kept = stillEaten(other, saved);
    for (const m of kept) expect(other.meals.find((x) => x.meal === m)!.items.map((i) => i.id)).toEqual(saved.find((s) => s.meal === m)!.dishIds);
    expect(eatenMeals(undefined, ["lunch"])).toEqual([]);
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

  it("finds library dishes without Vietnamese marks and scales a dish by its portion", () => {
    expect(fold("Phở Bò Đặc Biệt")).toBe("pho bo dac biet");
    const hits = searchDishes("pho");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => fold(h.name).includes("pho"))).toBe(true);
    expect(searchDishes("zzzz-khong-co")).toEqual([]);
    const id = hits[0]!.id;
    const one = libraryItem(id, 1)!, two = libraryItem(id, 2)!;
    expect(two.kcal).toBeCloseTo(one.kcal * 2, -1);
    expect(libraryItem(id, 0)).toBeNull();
    expect(libraryItem("no_such_dish", 1)).toBeNull();
  });

  it("counts what was eaten instead of the plan, saves it, and shows it again after a reload", () => {
    const day = realWeek(2080, 128, 42)!.days[0]!;
    const lib = libraryItem(searchDishes("")[0]!.id, 1.5)!;
    const own = { name: "Trà sữa", portion: 1, kcal: 350, protein: 4, carbs: 60, fiber: 0 };
    const swaps = { breakfast: [lib, own], snack: [own] };
    const ate = ["breakfast", "lunch", "snack"];
    const t = dayTotals(day, ate, swaps);
    const lunch = eatenTotals(day, ["lunch"]);
    expect(t.k).toBe(lunch.k + sumItems([lib, own]).k + 350);
    const saved = eatenMeals(day, ate, swaps);
    const bf = saved.find((m) => m.meal === "breakfast")!;
    expect(bf.dishIds).toEqual([lib.id]);
    expect(bf.items).toEqual([lib, own]);
    expect(bf.kcal).toBe(sumItems([lib, own]).k);
    expect(saved.find((m) => m.meal === "lunch")!.items).toBeUndefined();
    const back = restoreEaten(day, saved);
    expect(back.ate.sort()).toEqual([...ate].sort());
    expect(back.swaps).toEqual(swaps);
  });
});

describe("adjusting a logged dish", () => {
  it("recomputes numbers from the ingredient table when parts change, and names what changed", () => {
    const base = adjustedItem("pho_bo", 1, {})!;
    expect(base.name).toBe("Phở bò tái");
    expect(Math.abs(base.kcal - libraryItem("pho_bo", 1)!.kcal)).toBeLessThanOrEqual(1);
    const more = adjustedItem("pho_bo", 1, { rice_noodle: 1.5, "+oil": 1 })!;
    expect(more.kcal).toBeGreaterThan(base.kcal + 80);
    expect(more.name).toBe("Phở bò tái (nhiều bún/bánh phở, thêm nước béo)");
    const none = adjustedItem("pho_bo", 1, { beef_lean: 0 })!;
    expect(none.protein).toBeLessThan(base.protein);
    expect(adjustedItem("pho_bo", 1, { beef_lean: 0 }, "en")!.name).toMatch(/^Phở bò tái \(no /);
    expect(dishParts("pho_bo").map((p) => p.id)).toContain("rice_noodle");
    expect(adjustedItem("nope", 1, {})).toBeNull();
  });

  it("sends only the item fields the API accepts", () => {
    const it = { ...adjustedItem("pho_bo", 1, { rice_noodle: 0.5 })!, lv: { rice_noodle: 0.5 } } as never;
    const [m] = eatenMeals(undefined, [], { lunch: [it] });
    expect(Object.keys(m!.items![0]!).sort()).toEqual(["carbs", "fiber", "id", "kcal", "name", "portion", "protein"]);
  });
});

describe("rebalancing the rest of today", () => {
  const w = realWeek(2000, 110, 7)!;
  const day = w.days[0]!;
  const first = day.meals[0]!.meal;
  const big = { [first]: [{ name: "Ăn ngoài", portion: 1, kcal: 1400, protein: 20, carbs: 150, fiber: 2 }] };

  it("flags a day that a big meal out pushed over, and leaves an on-plan day alone", () => {
    expect(checkDay(day, [], {}, { kcal: 2000, protein: 110 })!.matters).toBe(false);
    const c = checkDay(day, [first], big, { kcal: 2000, protein: 110 })!;
    expect(c.matters).toBe(true);
    expect(c.gap.kcal).toBeGreaterThan(0);
    expect(c.left).not.toContain(first);
  });

  it("previews smaller portions that narrow the gap, touching only meals not eaten", () => {
    const before = checkDay(day, [first], big, { kcal: 2000, protein: 110 })!;
    const p = previewRebalance(day, [first], big, { kcal: 2000, protein: 110 }, "portions")!;
    expect(Object.keys(p.override)).not.toContain(first);
    expect(Math.abs(p.gap.kcal)).toBeLessThan(Math.abs(before.gap.kcal));
    const after = withOverride(day, p.override)!;
    expect(after.meals.find((m) => m.meal === first)).toEqual(day.meals.find((m) => m.meal === first));
  });
});

describe("meal balance", () => {
  it("keeps every meal between a tenth and half of the day", { timeout: 60000 }, () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const w = realWeek(2080, 128, seed)!;
      for (const d of w.days) {
        for (const m of d.meals) {
          const share = m.items.reduce((s, i) => s + i.kcal, 0) / d.kcal;
          expect(share).toBeGreaterThan(0.1);
          expect(share).toBeLessThan(0.5);
        }
      }
    }
  });
});

describe("shopGroup", () => {
  it("puts each ingredient on a sensible shelf", () => {
    expect(shopGroup("Eggplant, raw")).toBe("veg");
    expect(shopGroup("Egg, whole, raw, fresh")).toBe("protein");
    expect(shopGroup("Sugar-apples, (sweetsop), raw")).toBe("veg");
    expect(shopGroup("Sugars, granulated")).toBe("season");
    expect(shopGroup("Soup, ramen noodle, any flavor, dry")).toBe("starch");
    expect(shopGroup("Mung beans, mature seeds, sprouted, raw")).toBe("veg");
    expect(shopGroup("Yambean (jicama), raw")).toBe("veg");
    expect(shopGroup("Milk, whole, 3.25% milkfat")).toBe("other");
  });
});
