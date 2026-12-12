/**
 * Daily calorie and macro targets.
 *
 * Sources (see docs and the product plan for full citations):
 * - BMR: Mifflin et al., Am J Clin Nutr 1990; Katch–McArdle when a trusted body-fat % is known.
 * - Activity factors: ranges from FAO/WHO/UNU "Human energy requirements"; the exact value per
 *   row is an AI proposal from the product plan.
 * - Cutting: Helms et al. 2014, Roberts et al. 2020 (0.5–1 %/week, protein 2.3–3.1 g/kg lean mass).
 * - Maintain / bulking protein: Morton et al. 2018 (benefit plateaus near 1.6 g/kg); default 1.8.
 * - Bulking surplus 10–20 %: Iraki et al. 2019.
 * - Calorie floor: never below estimated BMR, 1,500 kcal (male) / 1,200 kcal (female),
 *   AHA/ACC/TOS 2013.
 * - Fiber: 14 g per 1,000 kcal (Academy of Nutrition and Dietetics).
 * Values marked "AI" are operating conventions without a dedicated study.
 */

export type Sex = "male" | "female";
export type Goal = "lose" | "cut_preserve" | "maintain" | "muscle" | "gain";
export type Phase = "cutting" | "maintain" | "bulking";
export type Activity = "sedentary" | "sedentary_training" | "active" | "very_active";

/** Energy in 1 kg of body-weight change. Approximate; corrected by the weekly adaptive loop. */
export const KCAL_PER_KG = 7700;

export const ACTIVITY_FACTORS: Record<Activity, number> = {
  sedentary: 1.45, // mostly sitting, 0–2 workouts/week
  sedentary_training: 1.6, // mostly sitting, 3–5 one-hour workouts/week
  active: 1.8, // ~1 h training most days, or standing/walking job
  very_active: 2.1, // heavy manual work, or ~2 h hard training daily
};

export const GOAL_PHASE: Record<Goal, Phase> = {
  lose: "cutting",
  cut_preserve: "cutting",
  maintain: "maintain",
  muscle: "bulking",
  gain: "bulking",
};

export interface TargetInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: Activity;
  goal: Goal;
  /** Trusted body-fat percentage (e.g. InBody/DEXA). Omit when unknown or self-estimated. */
  bodyFatPct?: number;
  /** Weekly weight change for cutting, as a positive % of body weight (0.5–1). Default 0.5. */
  cutRatePctPerWeek?: number;
  /** True when the safety questions block weight loss (e.g. eating-disorder history, pregnancy). */
  weightLossBlocked?: boolean;
  /** Protein set by the user's doctor (e.g. chronic kidney disease), in g per kg body weight. */
  proteinOverrideGPerKg?: number;
}

export interface Targets {
  phase: Phase;
  bmr: number;
  maintenanceKcal: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number;
  /** True when the calorie floor raised the target. */
  floorApplied: boolean;
  warnings: TargetWarning[];
}

export type TargetWarning = "carbs_below_5g_per_kg" | "protein_set_by_doctor";

export class TargetError extends Error {
  constructor(
    readonly code: "under_16" | "weight_loss_blocked" | "invalid_input",
    message: string,
  ) {
    super(message);
    this.name = "TargetError";
  }
}

export function bmrMifflin(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "male" ? 5 : -161);
}

export function bmrKatchMcArdle(weightKg: number, bodyFatPct: number): number {
  const leanKg = weightKg * (1 - bodyFatPct / 100);
  return 370 + 21.6 * leanKg;
}

/** Lowest calorie target the app will ever set or save. */
export function calorieFloor(sex: Sex, bmr: number): number {
  return Math.max(bmr, sex === "male" ? 1500 : 1200);
}

function validate(i: TargetInput): void {
  if (!Number.isFinite(i.age) || i.age < 16) {
    throw new TargetError("under_16", "Hara is for people aged 16 and over.");
  }
  const bad =
    !(i.heightCm >= 120 && i.heightCm <= 230) ||
    !(i.weightKg >= 30 && i.weightKg <= 300) ||
    (i.bodyFatPct !== undefined && !(i.bodyFatPct >= 3 && i.bodyFatPct <= 70)) ||
    (i.cutRatePctPerWeek !== undefined && !(i.cutRatePctPerWeek > 0 && i.cutRatePctPerWeek <= 1)) ||
    (i.proteinOverrideGPerKg !== undefined && !(i.proteinOverrideGPerKg > 0 && i.proteinOverrideGPerKg <= 3.5));
  if (bad) throw new TargetError("invalid_input", "Body measurements are out of range.");
  if (i.weightLossBlocked && GOAL_PHASE[i.goal] === "cutting") {
    throw new TargetError("weight_loss_blocked", "Weight-loss goals are not available for this profile.");
  }
}

const round = (n: number) => Math.round(n);

export function computeTargets(input: TargetInput): Targets {
  validate(input);
  const { sex, age, heightCm, weightKg, activity, goal, bodyFatPct } = input;
  const phase = GOAL_PHASE[goal];

  const bmr =
    bodyFatPct === undefined
      ? bmrMifflin(sex, weightKg, heightCm, age)
      : bmrKatchMcArdle(weightKg, bodyFatPct);
  const maintenance = bmr * ACTIVITY_FACTORS[activity];

  let kcal: number;
  if (phase === "cutting") {
    const ratePct = input.cutRatePctPerWeek ?? 0.5;
    const dailyDeficit = ((weightKg * ratePct) / 100) * (KCAL_PER_KG / 7);
    kcal = maintenance - dailyDeficit;
  } else if (phase === "bulking") {
    // muscle = low end of the 10–20 % surplus; gain = 15 % (AI: midpoint, tune with data).
    kcal = maintenance * (goal === "gain" ? 1.15 : 1.1);
  } else {
    kcal = maintenance;
  }

  const floor = calorieFloor(sex, bmr);
  const floorApplied = kcal < floor;
  if (floorApplied) kcal = floor;

  // Protein.
  const warnings: TargetWarning[] = [];
  let proteinG: number;
  if (input.proteinOverrideGPerKg !== undefined) {
    proteinG = input.proteinOverrideGPerKg * weightKg;
    warnings.push("protein_set_by_doctor");
  } else if (phase === "cutting") {
    if (bodyFatPct !== undefined) {
      const leanKg = weightKg * (1 - bodyFatPct / 100);
      proteinG = leanKg * (goal === "cut_preserve" ? 2.8 : 2.3);
    } else {
      // AI: without a trusted body-fat %, 2.2 g/kg body weight (inside Helms' range at ~15 % fat).
      proteinG = 2.2 * weightKg;
    }
  } else {
    proteinG = 1.8 * weightKg;
  }

  // Fat: 25 % of calories (inside 15–30 % cutting / 20–35 % otherwise).
  const fatG = (kcal * 0.25) / 9;
  const carbsG = Math.max(0, (kcal - proteinG * 4 - fatG * 9) / 4);
  if (phase !== "cutting" && carbsG < 5 * weightKg) warnings.push("carbs_below_5g_per_kg");

  return {
    phase,
    bmr: round(bmr),
    maintenanceKcal: round(maintenance),
    kcal: round(kcal),
    proteinG: round(proteinG),
    fatG: round(fatG),
    carbsG: round(carbsG),
    fiberG: round((kcal / 1000) * 14),
    floorApplied,
    warnings,
  };
}

export interface CustomTargets {
  kcal: number;
  proteinG: number;
  fatG: number;
}

export type CustomCheck =
  | { ok: false; reason: "below_floor"; minKcal: number }
  | { ok: true; warnings: ("protein_below_1_6g_per_kg" | "fat_below_15_pct")[] };

/** Checks user-entered targets before saving: the floor blocks, the rest only warns. */
export function checkCustomTargets(
  t: CustomTargets,
  person: { sex: Sex; age: number; heightCm: number; weightKg: number },
): CustomCheck {
  const floor = round(calorieFloor(person.sex, bmrMifflin(person.sex, person.weightKg, person.heightCm, person.age)));
  if (t.kcal < floor) return { ok: false, reason: "below_floor", minKcal: floor };
  const warnings: ("protein_below_1_6g_per_kg" | "fat_below_15_pct")[] = [];
  if (t.proteinG < 1.6 * person.weightKg) warnings.push("protein_below_1_6g_per_kg");
  if (t.fatG * 9 < 0.15 * t.kcal) warnings.push("fat_below_15_pct");
  return { ok: true, warnings };
}
