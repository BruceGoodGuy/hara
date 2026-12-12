import { describe, expect, it } from "vitest";
import { estimateMaintenance, nextWeeklyTarget, weightTrend } from "../src";

describe("weightTrend", () => {
  it("smooths daily noise", () => {
    const t = weightTrend([70, 71, 69, 70.5, 69.5]);
    expect(t[0]).toBe(70);
    expect(Math.max(...t) - Math.min(...t)).toBeLessThan(0.3);
  });
});

describe("estimateMaintenance", () => {
  it("losing 0.5 kg/week on 2,000 kcal means maintenance ≈ 2,550", () => {
    expect(estimateMaintenance(2000, -0.5)).toBeCloseTo(2550);
  });
});

describe("nextWeeklyTarget", () => {
  const base = { weightKg: 80, floorKcal: 1600, band: [-1, -0.5] as const };
  it("keeps the target when the rate is inside the band", () => {
    expect(nextWeeklyTarget({ ...base, currentTargetKcal: 2200, observedRatePct: -0.7 })).toBe(2200);
  });
  it("lowers by at most 150 kcal when losing too slowly", () => {
    expect(nextWeeklyTarget({ ...base, currentTargetKcal: 2200, observedRatePct: 0 })).toBe(2050);
  });
  it("raises when losing too fast", () => {
    expect(nextWeeklyTarget({ ...base, currentTargetKcal: 2000, observedRatePct: -1.5 })).toBe(2150);
  });
  it("never goes below the floor", () => {
    expect(nextWeeklyTarget({ ...base, currentTargetKcal: 1650, observedRatePct: 0 })).toBe(1600);
  });
});
