import { describe, expect, it } from "vitest";
import { MenuError, planWeek, type MenuDish } from "../src/menu";

const m = (kcal: number, protein_g: number) => ({ kcal, protein_g, carbs_g: kcal / 8, fat_g: kcal / 30 });
const dishes: MenuDish[] = [
  ...Array.from({ length: 10 }, (_, i): MenuDish => ({ id: `one${i}`, kind: "one", meals: ["breakfast", "lunch", "dinner"], perServing: m(450 + i * 10, 25 + i), flags: [] })),
  ...Array.from({ length: 10 }, (_, i): MenuDish => ({ id: `main${i}`, kind: "main", meals: ["lunch", "dinner"], perServing: m(300 + i * 10, 28 + i), flags: i < 5 ? ["high_sodium"] : [] })),
  { id: "canh", kind: "soup", meals: ["lunch", "dinner"], perServing: m(120, 8), flags: [] },
  { id: "rau", kind: "side", meals: ["lunch", "dinner"], perServing: m(100, 4), flags: [] },
  { id: "com", kind: "starch", meals: ["lunch", "dinner"], perServing: m(260, 5), flags: [] },
  { id: "sua_chua", kind: "snack", meals: ["snack", "breakfast"], perServing: m(150, 12), flags: [] },
  { id: "chuoi", kind: "snack", meals: ["snack", "breakfast"], perServing: m(100, 1), flags: [] },
];
const target = { kcal: 2000, protein_g: 120 };

describe("planWeek", () => {
  it("is deterministic for a seed and changes with the seed", () => {
    const a = planWeek({ dishes, target, seed: 1 });
    expect(planWeek({ dishes, target, seed: 1 })).toEqual(a);
    expect(planWeek({ dishes, target, seed: 2 })).not.toEqual(a);
  });

  it("builds 7 days of breakfast, lunch and dinner near the targets", () => {
    const w = planWeek({ dishes, target, seed: 3 });
    expect(w.days).toHaveLength(7);
    for (const d of w.days) {
      expect(d.meals.map((x) => x.meal)).toEqual(["breakfast", "lunch", "dinner"]);
      expect(Math.abs(d.totals.kcal - target.kcal)).toBeLessThanOrEqual(target.kcal * 0.1);
      for (const meal of d.meals) for (const i of meal.items) {
        expect(i.portion).toBeGreaterThanOrEqual(0.5);
        expect(i.portion).toBeLessThanOrEqual(2);
      }
    }
  });

  it("adds a snack for high calorie targets", () => {
    const w = planWeek({ dishes, target: { kcal: 2800, protein_g: 150 }, seed: 4 });
    expect(w.days[0]!.meals.map((x) => x.meal)).toContain("snack");
  });

  it("cooks dinner once for next day's lunch, with each meal's own portion", () => {
    const w = planWeek({ dishes, target, seed: 5 });
    for (let d = 0; d < 6; d++) {
      const dinner = w.days[d]!.meals.find((x) => x.meal === "dinner")!.items;
      const lunch = w.days[d + 1]!.meals.find((x) => x.meal === "lunch")!.items;
      expect(lunch.map((i) => i.dishId)).toEqual(dinner.map((i) => i.dishId));
      expect(lunch.every((i) => i.leftover)).toBe(true);
      dinner.forEach((i, k) => expect(i.cookServings).toBe(i.portion + lunch[k]!.portion));
    }
    expect(w.days[0]!.meals.find((x) => x.meal === "lunch")!.items.some((i) => i.leftover)).toBe(false);
    expect(w.days[6]!.meals.find((x) => x.meal === "dinner")!.items.some((i) => i.cookServings)).toBe(false);
  });

  it("can turn cook-once off", () => {
    const w = planWeek({ dishes, target, seed: 5, cookOnce: false });
    const all = w.days.flatMap((d) => d.meals.flatMap((x) => x.items));
    expect(all.some((i) => i.leftover || i.cookServings)).toBe(false);
  });

  it("leaves out dishes flagged for the person's conditions", () => {
    const w = planWeek({ dishes, target, seed: 6, conditions: ["hypertension"] });
    expect(w.avoidedFlags).toEqual(["high_sodium"]);
    const ids = w.days.flatMap((d) => d.meals.flatMap((x) => x.items.map((i) => i.dishId)));
    expect(ids.some((id) => ["main0", "main1", "main2", "main3", "main4"].includes(id))).toBe(false);
  });

  it("does not repeat a main or one-bowl dish when the pool allows", () => {
    const w = planWeek({ dishes, target, seed: 7, cookOnce: false });
    const cooked = w.days.flatMap((d) => d.meals.flatMap((x) => x.items.map((i) => i.dishId))).filter((id) => /^(one|main)/.test(id));
    expect(new Set(cooked).size).toBe(Math.min(cooked.length, 20));
  });

  it("explains when no dish fits a meal", () => {
    const onlyFlagged = dishes.map((d) => ({ ...d, flags: ["high_purine" as const] }));
    expect(() => planWeek({ dishes: onlyFlagged, target, seed: 1, conditions: ["gout"] })).toThrow(MenuError);
  });

  it("rejects non-positive targets", () => {
    expect(() => planWeek({ dishes, target: { kcal: 0, protein_g: 100 }, seed: 1 })).toThrow(RangeError);
  });
});
