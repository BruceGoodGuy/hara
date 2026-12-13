/**
 * Connects the /app screens to the signed-in account. Pure mapping between the screens' profile
 * shape and the API's, plus the few calls the app makes. Health answers (medical questions) and
 * weight are never sent from here.
 */
import { computeTargets, TargetError, type Activity, type Goal } from "@hara/core";

/** Profile as the app screens keep it (prototype shape). */
export interface ScreenProfile {
  age: number; sex: "f" | "m"; h: number; w: number; job: number; train: number;
  goal: string; lvl: number; budget: number; avoid: string[];
  [k: string]: unknown;
}

export interface ApiProfile {
  sex: "male" | "female"; birthYear: number; heightCm: number; activity: Activity; goal: Goal;
  cookingLevel: "beginner" | "home" | "confident"; budgetVnd: number; taste: { likes: string[]; avoids: string[] };
}

const GOAL_TO_API: Record<string, Goal> = { lose: "lose", cut: "cut_preserve", keep: "maintain", muscle: "muscle", gain: "gain" };
const GOAL_FROM_API: Record<Goal, string> = { lose: "lose", cut_preserve: "cut", maintain: "keep", muscle: "muscle", gain: "gain" };
const LEVELS = ["beginner", "home", "confident"] as const;

/** job: 0 sitting, 1 on feet, 2 heavy work; train: 0 none … 3 most days. */
export function activityOf(job: number, train: number): Activity {
  if (job >= 2 || (job === 1 && train >= 2)) return "very_active";
  if (job === 1 || train >= 3) return "active";
  return train >= 1 ? "sedentary_training" : "sedentary";
}
const ACTIVITY_BACK: Record<Activity, { job: number; train: number }> = {
  sedentary: { job: 0, train: 0 }, sedentary_training: { job: 0, train: 2 },
  active: { job: 1, train: 1 }, very_active: { job: 2, train: 2 },
};

const clip = (s: string) => s.trim().slice(0, 40);

export function toApi(p: ScreenProfile, year: number): ApiProfile {
  return {
    sex: p.sex === "m" ? "male" : "female",
    birthYear: year - Math.round(p.age),
    heightCm: Math.round(p.h),
    activity: activityOf(p.job, p.train),
    goal: GOAL_TO_API[p.goal] ?? "maintain",
    cookingLevel: LEVELS[Math.max(0, Math.min(2, p.lvl))] ?? "home",
    budgetVnd: Math.max(0, Math.min(10_000_000, Math.round(p.budget))),
    taste: { likes: [], avoids: p.avoid.map(clip).filter(Boolean).slice(0, 20) },
  };
}

/** Merges a saved profile into the screens' profile. Weight is not part of the profile. */
export function fromApi(a: ApiProfile, base: ScreenProfile, year: number): ScreenProfile {
  return {
    ...base,
    sex: a.sex === "male" ? "m" : "f",
    age: year - a.birthYear,
    h: a.heightCm,
    ...ACTIVITY_BACK[a.activity],
    goal: GOAL_FROM_API[a.goal],
    lvl: LEVELS.indexOf(a.cookingLevel),
    budget: a.budgetVnd,
    avoid: [...a.taste.avoids],
  };
}

/** Screen targets ({k,p,c,f}: kcal, protein, carbs, fibre) from the shared calculation, or null. */
export function screenTargets(p: ScreenProfile, weightKg: number, weightLossBlocked: boolean) {
  if (!(weightKg > 0)) return null;
  try {
    const t = computeTargets({
      sex: p.sex === "m" ? "male" : "female", age: p.age, heightCm: p.h, weightKg,
      // When a health answer rules out weight loss, show maintenance targets instead of an error.
      activity: activityOf(p.job, p.train), goal: weightLossBlocked ? "maintain" : (GOAL_TO_API[p.goal] ?? "maintain"),
    });
    return { k: t.kcal, p: t.proteinG, c: t.carbsG, f: t.fiberG };
  } catch (e) {
    if (e instanceof TargetError) return null;
    throw e;
  }
}

// ---------- network ----------

const json = { "content-type": "application/json" };
export type Fetch = typeof fetch;

export async function signedIn(f: Fetch = fetch): Promise<boolean> {
  const r = await f("/api/v1/me", { credentials: "same-origin" }).catch(() => null);
  return !!r && r.ok;
}

export async function loadProfile(f: Fetch = fetch): Promise<ApiProfile | null> {
  const r = await f("/api/v1/me/profile", { credentials: "same-origin" }).catch(() => null);
  if (!r?.ok) return null;
  const body = (await r.json().catch(() => null)) as { profile: ApiProfile | null } | null;
  return body?.profile ?? null;
}

export async function saveProfile(p: ApiProfile, f: Fetch = fetch): Promise<boolean> {
  const r = await f("/api/v1/me/profile", { method: "PUT", headers: json, credentials: "same-origin", body: JSON.stringify(p) }).catch(() => null);
  return !!r && r.status === 204;
}
