import { Hono, type Context } from "hono";
import { z } from "zod";
import { createWrappedDek, decryptField, encryptField, importKek, unwrapDek } from "@hara/crypto";
import { forUser } from "@hara/db";
import type { AppContext } from "../env";
import { problem } from "../problem";
import { audit } from "../audit";
import { NotConfiguredError } from "../auth/external";
import { randomToken } from "../auth/primitives";
import { onAuthError } from "../auth/routes";
import { requireSession, sameOrigin } from "../auth/session";

/**
 * /v1/me/* — the signed-in user's own data. The user id always comes from the session;
 * no route takes a user id from the request. Health data (weigh-ins) lives in hara-health,
 * encrypted with the user's own data key, and needs an active `health_data` consent.
 */
export const me = new Hono<AppContext>();
me.onError(onAuthError);
me.use("*", requireSession);

const core = (c: Context<AppContext>) => {
  if (!c.env.DB) throw new NotConfiguredError("DB");
  return forUser(c.env.DB, c.get("userId")!);
};

async function readJson(c: Context<AppContext>): Promise<unknown> {
  if (!c.req.header("content-type")?.startsWith("application/json")) return undefined;
  return c.req.json().catch(() => undefined);
}
const invalid = (c: Context<AppContext>, err?: z.ZodError) =>
  problem(c, 422, "validation_failed", "Some fields are missing or out of range", err?.issues.map((i) => i.path.join(".")).join(", "));

// ---------- profile (hara-core, not health data) ----------

const tasteList = z.array(z.string().trim().min(1).max(40)).max(20);
const ProfileSchema = z.strictObject({
  sex: z.enum(["male", "female"]),
  birthYear: z.number().int().min(1900),
  heightCm: z.number().min(120).max(230),
  activity: z.enum(["sedentary", "sedentary_training", "active", "very_active"]),
  goal: z.enum(["lose", "cut_preserve", "maintain", "muscle", "gain"]),
  cookingLevel: z.enum(["beginner", "home", "confident"]),
  budgetVnd: z.number().int().min(0).max(10_000_000),
  taste: z.strictObject({ likes: tasteList, avoids: tasteList }),
});

interface ProfileRow {
  sex: string; birth_year: number; height_cm: number; activity: string; goal: string;
  cooking_level: string; budget_vnd: number; taste_json: string; updated_at: number;
}

me.get("/profile", async (c) => {
  const row = await core(c).first<ProfileRow>("SELECT * FROM profiles WHERE user_id = ?1");
  if (!row) return c.json({ profile: null });
  return c.json({
    profile: {
      sex: row.sex, birthYear: row.birth_year, heightCm: row.height_cm, activity: row.activity, goal: row.goal,
      cookingLevel: row.cooking_level, budgetVnd: row.budget_vnd, taste: JSON.parse(row.taste_json), updatedAt: row.updated_at,
    },
  });
});

me.put("/profile", sameOrigin, async (c) => {
  const parsed = ProfileSchema.safeParse(await readJson(c));
  if (!parsed.success) return invalid(c, parsed.error);
  const p = parsed.data;
  // Same 16+ rule as sign-up; the current year in Vietnam is close enough for a gate.
  if (new Date().getUTCFullYear() - p.birthYear < 16) return problem(c, 422, "age_below_minimum", "Hara is for people aged 16 and over");
  await core(c).run(
    `INSERT INTO profiles (user_id, sex, birth_year, height_cm, activity, goal, cooking_level, budget_vnd, taste_json, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
     ON CONFLICT (user_id) DO UPDATE SET sex = ?2, birth_year = ?3, height_cm = ?4, activity = ?5, goal = ?6,
       cooking_level = ?7, budget_vnd = ?8, taste_json = ?9, updated_at = ?10
     WHERE profiles.user_id = ?1`,
    p.sex, p.birthYear, p.heightCm, p.activity, p.goal, p.cookingLevel, p.budgetVnd, JSON.stringify(p.taste), Date.now(),
  );
  return c.body(null, 204);
});

// ---------- weigh-ins (hara-health, encrypted) ----------

async function health(c: Context<AppContext>) {
  const { HEALTH_DB, HEALTH_KEK } = c.env;
  if (!HEALTH_DB || !HEALTH_KEK) throw new NotConfiguredError("HEALTH_DB/HEALTH_KEK");
  const userId = c.get("userId")!;
  const consent = await core(c).first(
    "SELECT 1 AS ok FROM consents WHERE user_id = ?1 AND purpose = 'health_data' AND revoked_at IS NULL",
  );
  if (!consent) return null;
  const db = forUser(HEALTH_DB, userId);
  const kek = await importKek(HEALTH_KEK);
  const dek = async (create: boolean): Promise<CryptoKey | null> => {
    const row = await db.first<{ wrapped_dek: string }>("SELECT wrapped_dek FROM user_keys WHERE user_id = ?1");
    if (row) return unwrapDek(kek, userId, row.wrapped_dek);
    if (!create) return null;
    const version = Number(c.env.HEALTH_KEK_VERSION ?? "1");
    const w = await createWrappedDek(kek, version, userId);
    // Insert-if-absent + re-read: two first saves at once end up sharing one key.
    await db.run(
      "INSERT INTO user_keys (user_id, wrapped_dek, kek_version, created_at) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM user_keys WHERE user_id = ?1)",
      w.wrapped, w.kekVersion, Date.now(),
    );
    const stored = await db.first<{ wrapped_dek: string }>("SELECT wrapped_dek FROM user_keys WHERE user_id = ?1");
    return unwrapDek(kek, userId, stored!.wrapped_dek);
  };
  return { db, dek, userId };
}
const noConsent = (c: Context<AppContext>) =>
  problem(c, 403, "consent_required", "Turn on health data consent to save or see weigh-ins");

const IsoDay = z.iso.date();
const WEIGHT_FIELD = "weigh_in.kg";
const DAY_MS = 86_400_000;

me.put("/weigh-ins/:day", sameOrigin, async (c) => {
  const day = IsoDay.safeParse(c.req.param("day"));
  const body = z.strictObject({ kg: z.number().min(30).max(300) }).safeParse(await readJson(c));
  if (!day.success || !body.success) return invalid(c, body.error);
  const t = Date.parse(`${day.data}T00:00:00Z`);
  if (t > Date.now() + DAY_MS || t < Date.UTC(2000, 0, 1)) return problem(c, 422, "validation_failed", "Day is out of range", "day");
  const h = await health(c);
  if (!h) return noConsent(c);
  const value = await encryptField((await h.dek(true))!, h.userId, WEIGHT_FIELD, String(Math.round(body.data.kg * 10) / 10));
  await h.db.run(
    "INSERT INTO weigh_ins (id, user_id, day, value_enc) VALUES (?2, ?1, ?3, ?4) ON CONFLICT (user_id, day) DO UPDATE SET value_enc = ?4 WHERE weigh_ins.user_id = ?1",
    randomToken(16), day.data, value,
  );
  await audit(c, "health.weigh_in.saved", { type: "user", id: h.userId });
  return c.body(null, 204);
});

me.get("/weigh-ins", async (c) => {
  const q = z.object({ from: IsoDay.optional(), to: IsoDay.optional() }).safeParse(c.req.query());
  if (!q.success) return invalid(c, q.error);
  const to = q.data.to ?? new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const from = q.data.from ?? new Date(Date.parse(to) - 89 * DAY_MS).toISOString().slice(0, 10);
  if (from > to || Date.parse(to) - Date.parse(from) > 366 * DAY_MS) return problem(c, 422, "validation_failed", "Range must be 1 to 367 days", "from,to");
  const h = await health(c);
  if (!h) return noConsent(c);
  const key = await h.dek(false);
  if (!key) return c.json({ weighIns: [] });
  const rows = await h.db.all<{ day: string; value_enc: string }>(
    "SELECT day, value_enc FROM weigh_ins WHERE user_id = ?1 AND day BETWEEN ?2 AND ?3 ORDER BY day",
    from, to,
  );
  const weighIns = await Promise.all(rows.map(async (r) => ({ day: r.day, kg: Number(await decryptField(key, h.userId, WEIGHT_FIELD, r.value_enc)) })));
  return c.json({ weighIns });
});

me.delete("/weigh-ins/:day", sameOrigin, async (c) => {
  const day = IsoDay.safeParse(c.req.param("day"));
  if (!day.success) return invalid(c);
  // Deleting needs no consent: people can always remove their own health data.
  if (!c.env.HEALTH_DB) throw new NotConfiguredError("HEALTH_DB");
  const userId = c.get("userId")!;
  await forUser(c.env.HEALTH_DB, userId).run("DELETE FROM weigh_ins WHERE user_id = ?1 AND day = ?2", day.data);
  await audit(c, "health.weigh_in.deleted", { type: "user", id: userId });
  return c.body(null, 204);
});

// ---------- meals eaten (hara-health, encrypted) ----------

const MEAL_FIELD = "meal_day.v1";
const Num = (max: number) => z.number().min(0).max(max);
const MealDay = z.strictObject({
  meals: z.array(z.strictObject({
    meal: z.enum(["breakfast", "lunch", "dinner", "snack"]),
    dishIds: z.array(z.string().regex(/^[a-z0-9_-]{1,64}$/)).max(12),
    kcal: Num(5000), protein: Num(400), carbs: Num(800), fiber: Num(200),
    // What was actually eaten when it differs from the plan: library dishes (id) or the person's own
    // entries (name and numbers they typed). Stored inside the same encrypted blob.
    items: z.array(z.strictObject({
      id: z.string().regex(/^[a-z0-9_-]{1,64}$/).optional(),
      name: z.string().trim().min(1).max(60),
      portion: z.number().min(0.25).max(10),
      kcal: Num(5000), protein: Num(400), carbs: Num(800), fiber: Num(200),
    })).max(12).optional(),
  })).max(4).refine((m) => new Set(m.map((x) => x.meal)).size === m.length, "one entry per meal"),
});

me.put("/meals/:day", sameOrigin, async (c) => {
  const day = IsoDay.safeParse(c.req.param("day"));
  const body = MealDay.safeParse(await readJson(c));
  if (!day.success || !body.success) return invalid(c, body.error);
  const t = Date.parse(`${day.data}T00:00:00Z`);
  if (t > Date.now() + DAY_MS || t < Date.UTC(2000, 0, 1)) return problem(c, 422, "validation_failed", "Day is out of range", "day");
  const h = await health(c);
  if (!h) return problem(c, 403, "consent_required", "Turn on health data consent to save or see meals");
  if (body.data.meals.length === 0) {
    await h.db.run("DELETE FROM meal_days WHERE user_id = ?1 AND day = ?2", day.data);
  } else {
    const value = await encryptField((await h.dek(true))!, h.userId, MEAL_FIELD, JSON.stringify(body.data));
    await h.db.run(
      "INSERT INTO meal_days (id, user_id, day, value_enc) VALUES (?2, ?1, ?3, ?4) ON CONFLICT (user_id, day) DO UPDATE SET value_enc = ?4 WHERE meal_days.user_id = ?1",
      randomToken(16), day.data, value,
    );
  }
  await audit(c, "health.meals.saved", { type: "user", id: h.userId });
  return c.body(null, 204);
});

me.get("/meals", async (c) => {
  const q = z.object({ from: IsoDay, to: IsoDay }).safeParse(c.req.query());
  if (!q.success) return invalid(c, q.error);
  const { from, to } = q.data;
  if (from > to || Date.parse(to) - Date.parse(from) > 366 * DAY_MS) return problem(c, 422, "validation_failed", "Range must be 1 to 367 days", "from,to");
  const h = await health(c);
  if (!h) return problem(c, 403, "consent_required", "Turn on health data consent to save or see meals");
  const key = await h.dek(false);
  if (!key) return c.json({ days: [] });
  const rows = await h.db.all<{ day: string; value_enc: string }>(
    "SELECT day, value_enc FROM meal_days WHERE user_id = ?1 AND day BETWEEN ?2 AND ?3 ORDER BY day",
    from, to,
  );
  const days = await Promise.all(rows.map(async (r) => ({ day: r.day, ...(JSON.parse(await decryptField(key, h.userId, MEAL_FIELD, r.value_enc)) as object) })));
  return c.json({ days });
});

// Deleting needs no consent: people can always remove their own health data.
me.delete("/meals", sameOrigin, async (c) => {
  if (!c.env.HEALTH_DB) throw new NotConfiguredError("HEALTH_DB");
  const userId = c.get("userId")!;
  await forUser(c.env.HEALTH_DB, userId).run("DELETE FROM meal_days WHERE user_id = ?1");
  await audit(c, "health.meals.deleted", { type: "user", id: userId });
  return c.body(null, 204);
});

// ---------- weekly menu (read) ----------

me.get("/plans/:weekStart", async (c) => {
  const week = IsoDay.safeParse(c.req.param("weekStart"));
  if (!week.success || new Date(`${week.data}T00:00:00Z`).getUTCDay() !== 1) {
    return problem(c, 422, "validation_failed", "weekStart must be a Monday (YYYY-MM-DD)", "weekStart");
  }
  const db = core(c);
  const plan = await db.first<{ id: string; targets_json: string; created_by: string; rebuilds_used: number; created_at: number }>(
    "SELECT id, targets_json, created_by, rebuilds_used, created_at FROM plans WHERE user_id = ?1 AND week_start = ?2",
    week.data,
  );
  if (!plan) return problem(c, 404, "not_found", "No menu for this week yet");
  // Recipes are either the user's own or the shared published library.
  const items = await db.all<{ day: number; meal: string; portion_factor: number; recipe_id: string; slug: string; title: string; macros_json: string }>(
    `SELECT m.day, m.meal, m.portion_factor, r.id AS recipe_id, r.slug, r.title, r.macros_json
       FROM plans p JOIN menu_items m ON m.plan_id = p.id JOIN recipes r ON r.id = m.recipe_id
      WHERE p.user_id = ?1 AND p.id = ?2 AND (r.owner_id = ?1 OR (r.owner_id IS NULL AND r.status = 'published'))
      ORDER BY m.day, CASE m.meal WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 ELSE 3 END`,
    plan.id,
  );
  return c.json({
    weekStart: week.data,
    targets: JSON.parse(plan.targets_json),
    createdBy: plan.created_by,
    rebuildsUsed: plan.rebuilds_used,
    items: items.map((i) => ({ day: i.day, meal: i.meal, portionFactor: i.portion_factor, recipe: { id: i.recipe_id, slug: i.slug, title: i.title, macrosPerServing: JSON.parse(i.macros_json) } })),
  });
});
