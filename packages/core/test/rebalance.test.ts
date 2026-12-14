import { describe, expect, it } from "vitest";
import { dayGap, gapMatters, planTotals, rebalance, type PlanMeal } from "../src/rebalance";
import type { MenuDish } from "../src/menu";

const d = (id: string, kind: MenuDish["kind"], kcal: number, protein: number, flags: MenuDish["flags"] = []): MenuDish => ({
  id, kind, meals: ["lunch", "dinner"], perServing: { kcal, protein_g: protein, carbs_g: 0, fat_g: 0 }, flags,
});
const dishes = [d("rice_bowl", "one", 600, 15), d("chicken", "one", 450, 45), d("liver", "one", 400, 40, ["high_purine"]), d("pho", "one", 500, 25)];
const byId = new Map(dishes.map((x) => [x.id, x]));
const rest: PlanMeal[] = [{ meal: "dinner", items: [{ dishId: "rice_bowl", portion: 1 }] }];

describe("rebalancing the rest of the day", () => {
  it("measures the day's gap and only flags gaps that matter", () => {
    const gap = dayGap({ kcal: 1500, protein_g: 40 }, planTotals(rest, byId), { kcal: 2000, protein_g: 100 });
    expect(gap).toEqual({ kcal: 100, protein_g: -45 });
    expect(gapMatters(gap, { kcal: 2000, protein_g: 100 })).toBe(true);
    expect(gapMatters({ kcal: 60, protein_g: -3 }, { kcal: 2000, protein_g: 100 })).toBe(false);
  });

  it("shrinks portions when the day already ran over", () => {
    const out = rebalance(rest, { kcal: 300, protein_g: 8 }, "portions", dishes)!;
    expect(out[0]!.items[0]).toEqual({ dishId: "rice_bowl", portion: 0.5 });
  });

  it("swaps to a higher-protein dish of the same kind, skipping ones the conditions avoid", () => {
    const out = rebalance(rest, { kcal: 450, protein_g: 45 }, "swap", dishes, ["gout"])!;
    expect(out[0]!.items[0]!.dishId).toBe("chicken");
    expect(planTotals(out, byId).protein_g).toBeGreaterThanOrEqual(40);
  });

  it("returns null when no meal is left", () => {
    expect(rebalance([], { kcal: 500, protein_g: 30 }, "swap", dishes)).toBeNull();
  });
});
