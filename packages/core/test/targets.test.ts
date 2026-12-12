import { describe, expect, it } from "vitest";
import {
  TargetError,
  bmrKatchMcArdle,
  bmrMifflin,
  checkCustomTargets,
  computeTargets,
  type TargetInput,
} from "../src";

const man: TargetInput = {
  sex: "male", age: 30, heightCm: 175, weightKg: 70, activity: "sedentary_training", goal: "maintain",
};

describe("BMR", () => {
  it("Mifflin–St Jeor matches the published formula", () => {
    expect(bmrMifflin("male", 70, 175, 30)).toBeCloseTo(1648.75);
    expect(bmrMifflin("female", 60, 160, 30)).toBeCloseTo(1289);
  });
  it("Katch–McArdle uses lean mass", () => {
    expect(bmrKatchMcArdle(80, 20)).toBeCloseTo(370 + 21.6 * 64);
  });
});

describe("computeTargets", () => {
  it("maintain: kcal = BMR × activity, protein 1.8 g/kg, fat 25 %", () => {
    const t = computeTargets(man);
    expect(t.maintenanceKcal).toBe(2638);
    expect(t.kcal).toBe(2638);
    expect(t.proteinG).toBe(126);
    expect(t.fatG).toBe(73);
    expect(t.fiberG).toBe(37);
  });

  it("lose at 0.5 %/week: 70 kg → 385 kcal/day deficit, protein 2.2 g/kg", () => {
    const t = computeTargets({ ...man, goal: "lose" });
    expect(t.phase).toBe("cutting");
    expect(t.kcal).toBe(2638 - 385);
    expect(t.proteinG).toBe(154);
    expect(t.floorApplied).toBe(false);
  });

  it("cut with a trusted body-fat % uses lean mass for protein", () => {
    const t = computeTargets({ ...man, goal: "cut_preserve", bodyFatPct: 20 });
    expect(t.proteinG).toBe(Math.round(56 * 2.8));
  });

  it("muscle gain: 10 % surplus; gain: 15 %", () => {
    expect(computeTargets({ ...man, goal: "muscle" }).kcal).toBe(Math.round(2638.0 * 1.1));
    expect(computeTargets({ ...man, goal: "gain" }).kcal).toBe(Math.round(2638.0 * 1.15));
  });

  it("never goes below the calorie floor (female 1,200 or BMR)", () => {
    const t = computeTargets({
      sex: "female", age: 60, heightCm: 150, weightKg: 45, activity: "sedentary", goal: "lose", cutRatePctPerWeek: 1,
    });
    expect(t.floorApplied).toBe(true);
    expect(t.kcal).toBe(Math.round(Math.max(1200, bmrMifflin("female", 45, 150, 60))));
  });

  it("macros add up to the calorie target (±10 kcal)", () => {
    for (const goal of ["lose", "cut_preserve", "maintain", "muscle", "gain"] as const) {
      const t = computeTargets({ ...man, goal });
      expect(Math.abs(t.proteinG * 4 + t.fatG * 9 + t.carbsG * 4 - t.kcal)).toBeLessThanOrEqual(10);
    }
  });

  it("refuses under-16s", () => {
    expect(() => computeTargets({ ...man, age: 15 })).toThrowError(TargetError);
  });

  it("blocks weight-loss goals when safety answers block them, but allows maintain", () => {
    expect(() => computeTargets({ ...man, goal: "lose", weightLossBlocked: true })).toThrow(/not available/);
    expect(computeTargets({ ...man, weightLossBlocked: true }).phase).toBe("maintain");
  });

  it("uses the doctor's protein for kidney disease and says so", () => {
    const t = computeTargets({ ...man, proteinOverrideGPerKg: 0.8 });
    expect(t.proteinG).toBe(56);
    expect(t.warnings).toContain("protein_set_by_doctor");
  });

  it("rejects impossible measurements", () => {
    expect(() => computeTargets({ ...man, weightKg: 5 })).toThrow(TargetError);
    expect(() => computeTargets({ ...man, goal: "lose", cutRatePctPerWeek: 2 })).toThrow(TargetError);
  });
});

describe("checkCustomTargets", () => {
  const person = { sex: "male" as const, age: 30, heightCm: 175, weightKg: 70 };
  it("blocks targets below the floor and returns the minimum", () => {
    expect(checkCustomTargets({ kcal: 1400, proteinG: 150, fatG: 50 }, person)).toEqual({
      ok: false, reason: "below_floor", minKcal: 1649,
    });
  });
  it("warns but allows low protein or low fat", () => {
    expect(checkCustomTargets({ kcal: 2200, proteinG: 90, fatG: 30 }, person)).toEqual({
      ok: true, warnings: ["protein_below_1_6g_per_kg", "fat_below_15_pct"],
    });
  });
});
