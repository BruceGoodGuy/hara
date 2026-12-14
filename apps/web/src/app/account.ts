/**
 * Connects the /app screens to the signed-in account. Pure mapping between the screens' profile
 * shape and the API's, plus the few calls the app makes. Health answers (medical questions) and
 * weight are never sent from here.
 */
import { computeTargets, TargetError, type Activity, type Goal } from "@hara/core";
import type { EatenMeal } from "./real-week";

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
    return { k: t.kcal, p: t.proteinG, c: t.carbsG, f: t.fiberG, m: t.maintenanceKcal };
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

// ---------- health data: consent and weigh-ins ----------
// Weight is health data. It is sent only after the person agrees to the health_data consent,
// and the API stores it encrypted with their own key (hara-health).

export interface Me { healthConsent: boolean; aiConsent: boolean }

export async function logout(f: Fetch = fetch): Promise<boolean> {
  const r = await f("/api/v1/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => null);
  return !!r && r.ok;
}

export async function me(f: Fetch = fetch): Promise<Me | null> {
  const r = await f("/api/v1/me", { credentials: "same-origin" }).catch(() => null);
  if (!r?.ok) return null;
  const body = (await r.json().catch(() => null)) as { consents?: Array<{ purpose: string }> } | null;
  const has = (p: string) => !!body?.consents?.some((c) => c.purpose === p);
  return { healthConsent: has("health_data"), aiConsent: has("ai_processing") };
}

export async function setHealthConsent(granted: boolean, f: Fetch = fetch): Promise<boolean> {
  const r = await f("/api/v1/consents/health_data", { method: "PUT", headers: json, credentials: "same-origin", body: JSON.stringify({ granted }) }).catch(() => null);
  return !!r?.ok;
}

/** The person's own calendar day, YYYY-MM-DD. */
export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function saveWeighIn(day: string, kg: number, f: Fetch = fetch): Promise<boolean> {
  const r = await f(`/api/v1/me/weigh-ins/${day}`, { method: "PUT", headers: json, credentials: "same-origin", body: JSON.stringify({ kg: Math.round(kg * 10) / 10 }) }).catch(() => null);
  return !!r && r.status === 204;
}

export interface WeighIn { day: string; kg: number }

export async function loadWeighIns(from: string, to: string, f: Fetch = fetch): Promise<WeighIn[] | null> {
  const r = await f(`/api/v1/me/weigh-ins?from=${from}&to=${to}`, { credentials: "same-origin" }).catch(() => null);
  if (!r?.ok) return null;
  const body = (await r.json().catch(() => null)) as { weighIns?: WeighIn[] } | null;
  return body?.weighIns ?? null;
}

export async function deleteWeighIn(day: string, f: Fetch = fetch): Promise<boolean> {
  const r = await f(`/api/v1/me/weigh-ins/${day}`, { method: "DELETE", credentials: "same-origin" }).catch(() => null);
  return !!r && r.status === 204;
}

// Meals marked eaten are health data too: same consent, same encryption.
export interface MealDay { day: string; meals: EatenMeal[] }

export async function saveMeals(day: string, meals: readonly EatenMeal[], f: Fetch = fetch): Promise<boolean> {
  const r = await f(`/api/v1/me/meals/${day}`, { method: "PUT", headers: json, credentials: "same-origin", body: JSON.stringify({ meals }) }).catch(() => null);
  return !!r && r.status === 204;
}

export async function loadMeals(from: string, to: string, f: Fetch = fetch): Promise<MealDay[] | null> {
  const r = await f(`/api/v1/me/meals?from=${from}&to=${to}`, { credentials: "same-origin" }).catch(() => null);
  if (!r?.ok) return null;
  const body = (await r.json().catch(() => null)) as { days?: MealDay[] } | null;
  return body?.days ?? null;
}

export async function deleteMeals(f: Fetch = fetch): Promise<boolean> {
  const r = await f("/api/v1/me/meals", { method: "DELETE", credentials: "same-origin" }).catch(() => null);
  return !!r && r.status === 204;
}

/**
 * One value per day for the last `days` days, oldest first, for the trend chart. Days without a
 * weigh-in carry the last known weight forward; days before the first weigh-in are left out.
 */
export function dailySeries(list: readonly WeighIn[], today: string, days = 28): number[] {
  const byDay = new Map(list.map((w) => [w.day, w.kg]));
  const end = Date.parse(`${today}T00:00:00Z`);
  const out: number[] = [];
  let last: number | undefined;
  for (const w of [...list].sort((a, b) => a.day.localeCompare(b.day))) {
    if (Date.parse(`${w.day}T00:00:00Z`) < end - (days - 1) * 86_400_000) last = w.kg;
  }
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(end - i * 86_400_000).toISOString().slice(0, 10);
    last = byDay.get(day) ?? last;
    if (last !== undefined) out.push(last);
  }
  return out;
}

/** Withdrawal deletes first (reading the list needs consent), then revokes. */
export async function withdrawAndDelete(f: typeof fetch = fetch, now = new Date()): Promise<boolean> {
  const list = await loadWeighIns(localDay(new Date(now.getTime() - 366 * 86_400_000)), localDay(now), f);
  if (!list) return false;
  for (const w of list) if (!(await deleteWeighIn(w.day, f))) return false;
  if (!(await deleteMeals(f))) return false;
  return setHealthConsent(false, f);
}

// ---------- AI dishes ----------
// Sent only after the ai_processing consent. The request carries a library dish id and nothing
// about the person; the API checks plan limits and computes every number from the ingredient table.

export async function setAiConsent(granted: boolean, f: Fetch = fetch): Promise<boolean> {
  const r = await f("/api/v1/consents/ai_processing", { method: "PUT", headers: json, credentials: "same-origin", body: JSON.stringify({ granted }) }).catch(() => null);
  return !!r?.ok;
}

export interface AiDish {
  id: string; title: { vi: string; en: string }; minutes: number; meal: string;
  lines: { id: string; vi: string; en: string; grams: number }[];
  steps: { text: string; minutes?: number }[];
  kcal: number; protein: number; carbs: number; fat: number; fiber: number; flags: string[];
}

/** The new dish, or the API's problem code ("quota_exceeded", "not_configured", ...). */
export async function requestAiDish(likeDishId: string, f: Fetch = fetch): Promise<{ dish: AiDish } | { error: string }> {
  const r = await f("/api/v1/ai/dishes", { method: "POST", headers: json, credentials: "same-origin", body: JSON.stringify({ likeDishId }) }).catch(() => null);
  if (!r) return { error: "network" };
  const body = (await r.json().catch(() => null)) as { dish?: AiDish; code?: string } | null;
  return r.ok && body?.dish ? { dish: body.dish } : { error: body?.code ?? "error" };
}

export interface AiEstimate {
  ai: true; lines: { id: string; vi: string; en: string; grams: number }[];
  kcal: number; protein: number; carbs: number; fiber: number;
}

/** kcal and macros for a dish the person typed in, or the API's problem code. Sends only that text. */
export async function requestAiEstimate(text: string, f: Fetch = fetch): Promise<{ estimate: AiEstimate } | { error: string }> {
  const r = await f("/api/v1/ai/estimate", { method: "POST", headers: json, credentials: "same-origin", body: JSON.stringify({ text }) }).catch(() => null);
  if (!r) return { error: "network" };
  const body = (await r.json().catch(() => null)) as { estimate?: AiEstimate; code?: string } | null;
  return r.ok && body?.estimate ? { estimate: body.estimate } : { error: body?.code ?? "error" };
}
