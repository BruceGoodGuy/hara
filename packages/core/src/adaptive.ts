/**
 * Adaptive maintenance (TDEE) from real data, used after 14 days of weigh-ins and food logs.
 * Rules from the product plan: the weight trend is an exponentially weighted moving average,
 * not the difference of two weigh-ins; the calorie target moves at most 150 kcal per week
 * (AI convention), stays put while the weekly rate is inside the phase's target band, and
 * never goes below the calorie floor.
 */
import { KCAL_PER_KG } from "./targets";

/** Exponentially weighted trend of daily weigh-ins (oldest first). alpha 0.1 ≈ 10-day smoothing. */
export function weightTrend(dailyWeightsKg: readonly number[], alpha = 0.1): number[] {
  const out: number[] = [];
  let prev: number | undefined;
  for (const w of dailyWeightsKg) {
    prev = prev === undefined ? w : prev + alpha * (w - prev);
    out.push(prev);
  }
  return out;
}

/** Maintenance estimate: average intake minus the energy stored or lost per day. */
export function estimateMaintenance(avgIntakeKcal: number, trendChangeKgPerWeek: number): number {
  return avgIntakeKcal - (trendChangeKgPerWeek * KCAL_PER_KG) / 7;
}

export interface WeeklyAdjustInput {
  currentTargetKcal: number;
  /** Observed trend change as % of body weight per week (negative = losing). */
  observedRatePct: number;
  /** Target band for the phase, % per week, e.g. cutting [-1, -0.5]. */
  band: readonly [number, number];
  weightKg: number;
  floorKcal: number;
  maxStepKcal?: number;
}

export function nextWeeklyTarget(i: WeeklyAdjustInput): number {
  const [lo, hi] = i.band;
  const step = i.maxStepKcal ?? 150;
  if (i.observedRatePct >= lo && i.observedRatePct <= hi) return Math.max(i.currentTargetKcal, i.floorKcal);
  // Distance to the nearest band edge, converted to kcal/day, then clamped.
  const edge = i.observedRatePct < lo ? lo : hi;
  const gapKgPerWeek = ((edge - i.observedRatePct) / 100) * i.weightKg;
  const raw = (gapKgPerWeek * KCAL_PER_KG) / 7;
  const delta = Math.max(-step, Math.min(step, raw));
  return Math.round(Math.max(i.floorKcal, i.currentTargetKcal + delta));
}
