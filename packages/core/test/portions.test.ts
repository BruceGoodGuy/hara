import { describe, expect, it } from "vitest";
import { fitPortions, scaleIngredients, totalsFor, type Dish } from "../src/portions";

const day: Dish[] = [
  { id: "pho_ga", perServing: { kcal: 450, protein_g: 30, carbs_g: 60, fat_g: 10 } },
  { id: "com_ga", perServing: { kcal: 650, protein_g: 40, carbs_g: 80, fat_g: 18 } },
  { id: "ca_kho", perServing: { kcal: 500, protein_g: 35, carbs_g: 45, fat_g: 20 } },
  { id: "sua_chua", perServing: { kcal: 150, protein_g: 15, carbs_g: 12, fat_g: 4 } },
];

describe("fitPortions", () => {
  it("leaves portions at 1x when the day already fits", () => {
    const t = totalsFor(day, {});
    const r = fitPortions(day, { kcal: t.kcal, protein_g: t.protein_g });
    expect(Object.values(r.factors).every((f) => f === 1)).toBe(true);
    expect(r.withinTarget).toBe(true);
  });

  it("scales down for a cut and keeps protein near target", () => {
    const r = fitPortions(day, { kcal: 1500, protein_g: 110 });
    expect(Math.abs(r.totals.kcal - 1500)).toBeLessThanOrEqual(75);
    expect(r.totals.protein_g).toBeGreaterThanOrEqual(110 * 0.95);
    expect(r.withinTarget).toBe(true);
  });

  it("scales up for a bulk", () => {
    const r = fitPortions(day, { kcal: 2600, protein_g: 170 });
    expect(r.withinTarget).toBe(true);
    expect(r.totals.kcal).toBeGreaterThan(totalsFor(day, {}).kcal);
  });

  it("only uses servable steps within bounds", () => {
    const r = fitPortions(day, { kcal: 5000, protein_g: 400 });
    for (const f of Object.values(r.factors)) {
      expect(f).toBeGreaterThanOrEqual(0.5);
      expect(f).toBeLessThanOrEqual(2);
      expect((f * 4) % 1).toBe(0);
    }
    expect(r.withinTarget).toBe(false); // the day cannot reach this target, and says so
  });

  it("rejects bad input", () => {
    expect(() => fitPortions(day, { kcal: 0, protein_g: 100 })).toThrow(RangeError);
    expect(() => fitPortions([day[0]!, day[0]!], { kcal: 1000, protein_g: 60 })).toThrow(RangeError);
  });
});

describe("scaleIngredients", () => {
  it("rounds to kitchen-friendly amounts", () => {
    expect(scaleIngredients([{ ingredientId: "chicken", grams: 150 }, { ingredientId: "salt", grams: 3 }], 1.25)).toEqual([
      { ingredientId: "chicken", grams: 190 },
      { ingredientId: "salt", grams: 4 },
    ]);
  });
});
