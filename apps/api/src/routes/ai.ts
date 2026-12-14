import { Hono, type Context } from "hono";
import { z } from "zod";
import { recipeNutrition, type ReserveResult } from "@hara/core";
import { forUser } from "@hara/db";
import { dishes, ingredientById } from "@hara/library";
import type { AppContext } from "../env";
import { problem } from "../problem";
import { audit } from "../audit";
import { NotConfiguredError } from "../auth/external";
import { randomToken } from "../auth/primitives";
import { onAuthError } from "../auth/routes";
import { requireSession, sameOrigin } from "../auth/session";
import { appLimits, USER_LIMITS } from "../quota/limits";
import { DISH_ESTIMATE_VND, writeDish, type DishDraft, type DishWriter } from "../ai/dish";
import { ESTIMATE_VND, estimateDish, type DishEstimator, type EstimateDraft } from "../ai/estimate";

/**
 * /v1/ai/* — features that call a language model. Order of checks (docs/architecture.md §7):
 * session, `ai_processing` consent, configuration, plan, then a reservation in the user's and
 * the app's spend ledgers. Output is validated, mapped to the ingredient table, and its numbers
 * are recomputed in packages/core. New dishes are stored as the user's own drafts.
 */
export const ai = new Hono<AppContext>();
ai.onError(onAuthError);
ai.use("*", requireSession);

let writer: DishWriter = writeDish;
/** Tests swap the model call for a fake; production always uses writeDish. */
export const setDishWriter = (w: DishWriter) => {
  writer = w;
};

let estimator: DishEstimator = estimateDish;
/** Tests swap the model call for a fake; production always uses estimateDish. */
export const setEstimator = (e: DishEstimator) => {
  estimator = e;
};

const Id = z.string().regex(/^[a-z0-9_]{1,40}$/);
const Body = z.strictObject({
  meal: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(),
  likeDishId: Id.optional(),
  kcal: z.number().min(150).max(1500).optional(),
  protein: z.number().min(5).max(120).optional(),
  avoid: z.array(Id).max(20).default([]),
});

const URLISH = /https?:|www\.|<|>/i;

/** Checks the model's draft against the ingredient table; returns null when it can't be used. */
export function checkDraft(d: DishDraft, avoid: readonly string[]) {
  const lines = d.ingredients.map((i) => ({ ingredientId: i.id, grams: Math.round(i.grams) }));
  if (lines.length < 1 || lines.length > 15) return null;
  if (lines.some((l) => !ingredientById(l.ingredientId) || avoid.includes(l.ingredientId) || !(l.grams >= 1 && l.grams <= 1000))) return null;
  if (new Set(lines.map((l) => l.ingredientId)).size !== lines.length) return null;
  const title = { vi: d.title_vi.trim().slice(0, 80), en: d.title_en.trim().slice(0, 80) };
  if (!title.vi || !title.en || URLISH.test(title.vi + title.en)) return null;
  if (d.steps.length < 1 || d.steps.length > 12) return null;
  const steps = d.steps.map((s) => ({
    text: s.text.trim().slice(0, 300),
    ...(s.minutes && s.minutes >= 1 && s.minutes <= 120 ? { minutes: s.minutes } : {}),
  }));
  if (steps.some((s) => !s.text || URLISH.test(s.text))) return null;
  const minutes = Math.min(Math.max(Math.round(d.minutes) || 20, 5), 240);
  const nutrition = recipeNutrition(lines, 1, ingredientById);
  return { title, minutes, lines, steps, nutrition };
}

ai.post("/dishes", sameOrigin, async (c: Context<AppContext>) => {
  const raw = c.req.header("content-type")?.startsWith("application/json") ? await c.req.json().catch(() => undefined) : undefined;
  const body = Body.safeParse(raw ?? {});
  if (!body.success) return problem(c, 422, "validation_failed", "Some fields are missing or out of range", body.error.issues.map((i) => i.path.join(".")).join(", "));
  const { DB, QUOTA, ANTHROPIC_API_KEY } = c.env;
  if (!DB) throw new NotConfiguredError("DB");
  const userId = c.get("userId")!;
  const core = forUser(DB, userId);

  const consent = await core.first("SELECT 1 AS ok FROM consents WHERE user_id = ?1 AND purpose = 'ai_processing' AND revoked_at IS NULL");
  if (!consent) return problem(c, 403, "consent_required", "Turn on AI processing consent to get AI dishes");
  if (!ANTHROPIC_API_KEY) throw new NotConfiguredError("ANTHROPIC_API_KEY");
  if (!QUOTA) throw new NotConfiguredError("QUOTA");

  const sub = await core.first<{ status: string }>("SELECT status FROM subscriptions WHERE user_id = ?1");
  if (sub?.status === "expired") return problem(c, 402, "subscription_required", "AI dishes need an active plan");
  const limits = USER_LIMITS[sub?.status === "active" ? "active" : "trial"];

  const like = body.data.likeDishId ? dishes.find((d) => d.id === body.data.likeDishId) : undefined;
  if (body.data.likeDishId && !like) return problem(c, 422, "validation_failed", "Unknown dish", "likeDishId");
  const kcal = body.data.kcal ?? like?.nutrition.kcal ?? 550;
  const protein = body.data.protein ?? like?.nutrition.protein_g ?? 30;
  const avoid = body.data.avoid.filter((id) => ingredientById(id));
  const meal = body.data.meal ?? like?.meals[0] ?? "lunch";

  const id = `ai_${randomToken(12)}`;
  const userLedger = QUOTA.getByName(`user:${userId}`);
  const appLedger = QUOTA.getByName("app:global");
  const reservation = { id, kind: "new_dish" as const, estimateVnd: DISH_ESTIMATE_VND };
  const u = (await userLedger.reserve(reservation, limits)) as ReserveResult;
  if (!u.ok) return problem(c, 429, "quota_exceeded", "No AI dishes left in this period");
  const a = (await appLedger.reserve(reservation, appLimits(c.env.AI_BUDGET_VND))) as ReserveResult;
  if (!a.ok) {
    await userLedger.release(id);
    return problem(c, 429, "quota_exceeded", "AI dishes are paused for now");
  }

  let cost = 0;
  let dish: ReturnType<typeof checkDraft> = null;
  try {
    const out = await writer(ANTHROPIC_API_KEY, c.env.AI_GATEWAY_URL, {
      meal, kcal: Math.round(kcal), protein: Math.round(protein),
      like: like?.lines.map((l) => l.ingredientId) ?? [], avoid,
    });
    cost = out.costVnd;
    dish = out.draft ? checkDraft(out.draft, avoid) : null;
  } catch {
    await Promise.all([userLedger.release(id), appLedger.release(id)]);
    return problem(c, 502, "ai_unavailable", "The AI service did not answer. Try again later.");
  }
  await Promise.all([userLedger.settle(id, cost), appLedger.settle(id, cost)]);
  if (!dish) return problem(c, 502, "ai_unusable", "The AI answer could not be used. Try again.");

  const { flags, fiber_g, sodium_mg, ...macros } = dish.nutrition;
  const now = Date.now();
  await core.run(
    `INSERT INTO recipes (id, slug, status, source, owner_id, lang, title, servings, steps_json, ingredients_json, macros_json, meta_json, version, public, created_at, updated_at)
     SELECT ?2, ?2, 'draft', 'ai', ?1, 'vi', ?3, 1, ?4, ?5, ?6, ?7, 1, 0, ?8, ?8
     FROM consents WHERE user_id = ?1 AND purpose = 'ai_processing' AND revoked_at IS NULL`,
    id, dish.title.vi, JSON.stringify(dish.steps),
    JSON.stringify(dish.lines.map((l) => ({ ingredient_id: l.ingredientId, grams: l.grams }))),
    JSON.stringify({ ...macros, fiber_g, sodium_mg }),
    JSON.stringify({ title_en: dish.title.en, meal, cook_minutes: dish.minutes, flags, like: like?.id ?? null }),
    now,
  );
  await audit(c, "ai.dish.created", { type: "user", id: userId });
  return c.json({
    dish: {
      id, ai: true, reviewed: false, title: dish.title, minutes: dish.minutes, meal,
      lines: dish.lines.map((l) => {
        const i = ingredientById(l.ingredientId)!;
        return { id: l.ingredientId, vi: i.name_vi, en: i.name_en, grams: l.grams };
      }),
      steps: dish.steps,
      kcal: dish.nutrition.kcal, protein: dish.nutrition.protein_g, carbs: dish.nutrition.carbs_g,
      fat: dish.nutrition.fat_g, fiber: fiber_g, flags,
    },
  });
});

/** Checks the model's breakdown; returns null when it can't be used. */
export function checkEstimate(d: EstimateDraft) {
  if (!d.is_food) return null;
  const lines = d.ingredients.map((i) => ({ ingredientId: i.id, grams: Math.round(i.grams) }));
  if (lines.length < 1 || lines.length > 12) return null;
  if (lines.some((l) => !ingredientById(l.ingredientId) || !(l.grams >= 1 && l.grams <= 2000))) return null;
  if (new Set(lines.map((l) => l.ingredientId)).size !== lines.length) return null;
  return { lines, nutrition: recipeNutrition(lines, 1, ingredientById) };
}

const EstimateBody = z.strictObject({ text: z.string().trim().min(2).max(120).refine((t) => !URLISH.test(t)) });

/**
 * Estimates kcal and macros for a dish the person ate that isn't in the library. Same checks as
 * /dishes; counts against the spend caps only (kind "other"). Nothing is stored: the person
 * reviews the numbers and saves them into their own encrypted meal log.
 */
ai.post("/estimate", sameOrigin, async (c: Context<AppContext>) => {
  const raw = c.req.header("content-type")?.startsWith("application/json") ? await c.req.json().catch(() => undefined) : undefined;
  const body = EstimateBody.safeParse(raw ?? {});
  if (!body.success) return problem(c, 422, "validation_failed", "Type the dish you ate", "text");
  const { DB, QUOTA, ANTHROPIC_API_KEY } = c.env;
  if (!DB) throw new NotConfiguredError("DB");
  const userId = c.get("userId")!;
  const core = forUser(DB, userId);

  const consent = await core.first("SELECT 1 AS ok FROM consents WHERE user_id = ?1 AND purpose = 'ai_processing' AND revoked_at IS NULL");
  if (!consent) return problem(c, 403, "consent_required", "Turn on AI processing consent to get AI estimates");
  if (!ANTHROPIC_API_KEY) throw new NotConfiguredError("ANTHROPIC_API_KEY");
  if (!QUOTA) throw new NotConfiguredError("QUOTA");

  const sub = await core.first<{ status: string }>("SELECT status FROM subscriptions WHERE user_id = ?1");
  if (sub?.status === "expired") return problem(c, 402, "subscription_required", "AI estimates need an active plan");
  const limits = USER_LIMITS[sub?.status === "active" ? "active" : "trial"];

  const id = `est_${randomToken(12)}`;
  const userLedger = QUOTA.getByName(`user:${userId}`);
  const appLedger = QUOTA.getByName("app:global");
  const reservation = { id, kind: "other" as const, estimateVnd: ESTIMATE_VND };
  const u = (await userLedger.reserve(reservation, limits)) as ReserveResult;
  if (!u.ok) return problem(c, 429, "quota_exceeded", "No AI estimates left in this period");
  const a = (await appLedger.reserve(reservation, appLimits(c.env.AI_BUDGET_VND))) as ReserveResult;
  if (!a.ok) {
    await userLedger.release(id);
    return problem(c, 429, "quota_exceeded", "AI estimates are paused for now");
  }

  let cost = 0;
  let est: ReturnType<typeof checkEstimate> = null;
  try {
    const out = await estimator(ANTHROPIC_API_KEY, c.env.AI_GATEWAY_URL, body.data.text);
    cost = out.costVnd;
    est = out.draft ? checkEstimate(out.draft) : null;
  } catch {
    await Promise.all([userLedger.release(id), appLedger.release(id)]);
    return problem(c, 502, "ai_unavailable", "The AI service did not answer. Try again later.");
  }
  await Promise.all([userLedger.settle(id, cost), appLedger.settle(id, cost)]);
  if (!est) return problem(c, 502, "ai_unusable", "The AI could not break this dish down. Type the numbers instead.");
  await audit(c, "ai.estimate", { type: "user", id: userId });
  const n = est.nutrition;
  return c.json({
    estimate: {
      ai: true,
      lines: est.lines.map((l) => {
        const i = ingredientById(l.ingredientId)!;
        return { id: l.ingredientId, vi: i.name_vi, en: i.name_en, grams: l.grams };
      }),
      kcal: n.kcal, protein: n.protein_g, carbs: n.carbs_g, fiber: n.fiber_g,
    },
  });
});
