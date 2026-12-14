import { generateKekSecret } from "@hara/crypto";
import { testD1 } from "@hara/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";

const ORIGIN = "https://hara.test";
const app = createApp();
let env: Record<string, unknown>;
let links: string[];

beforeEach(() => {
  env = {
    APP_ENV: "local", APP_VERSION: "test", APP_ORIGIN: ORIGIN,
    DB: testD1("core"), AUDIT_DB: testD1("audit"), HEALTH_DB: testD1("health"),
    EMAIL_HASH_KEY: generateKekSecret(), PII_KEY: generateKekSecret(), HEALTH_KEK: generateKekSecret(),
  };
  links = [];
  vi.spyOn(console, "log").mockImplementation((msg: string) => {
    const m = /sign-in link: (\S+)/.exec(msg);
    if (m) links.push(m[1]!);
  });
});
afterEach(() => vi.restoreAllMocks());

const raw = (k: string) => (env[k] as ReturnType<typeof testD1>).raw;
const jarOf = (res: Response, jar: Record<string, string> = {}) => {
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair!.indexOf("=");
    jar[pair!.slice(0, i)] = pair!.slice(i + 1);
  }
  return jar;
};
const cookie = (jar: Record<string, string>) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");

async function signIn(email = "an@example.com") {
  const r1 = await app.request("/v1/auth/magic-link", {
    method: "POST", headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, ageConfirmed: true, termsAccepted: true, turnstileToken: "t" }),
  }, env);
  const jar = jarOf(r1);
  const u = new URL(links.at(-1)!);
  const r2 = await app.request(u.pathname.replace(/^\/api/, "") + u.search, { headers: { cookie: cookie(jar) } }, env);
  return { cookie: cookie(jarOf(r2)) };
}
function call(s: { cookie: string }, method: string, path: string, body?: unknown) {
  return app.request(`/v1${path}`, {
    method,
    headers: { cookie: s.cookie, origin: ORIGIN, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, env);
}
const grantHealth = (s: { cookie: string }, granted = true) => call(s, "PUT", "/consents/health_data", { granted });

const profile = {
  sex: "female", birthYear: 1995, heightCm: 160, activity: "active", goal: "cut_preserve",
  cookingLevel: "home", budgetVnd: 80_000, taste: { likes: ["cá"], avoids: ["ngò"] },
};

describe("/v1/me", () => {
  it("requires a session", async () => {
    expect((await app.request("/v1/me/profile", {}, env)).status).toBe(401);
  });

  it("saves and reads the profile; rejects unknown fields, under-16 and cross-origin writes", async () => {
    const s = await signIn();
    expect((await call(s, "GET", "/me/profile")).status).toBe(200);
    expect((await call(s, "PUT", "/me/profile", profile)).status).toBe(204);
    const got = (await (await call(s, "GET", "/me/profile")).json()) as { profile: typeof profile };
    expect(got.profile).toMatchObject(profile);
    expect((await call(s, "PUT", "/me/profile", { ...profile, userId: "x" })).status).toBe(422);
    const young = await call(s, "PUT", "/me/profile", { ...profile, birthYear: new Date().getUTCFullYear() - 14 });
    expect(((await young.json()) as { code: string }).code).toBe("age_below_minimum");
    const cross = await app.request("/v1/me/profile", {
      method: "PUT", headers: { cookie: s.cookie, origin: "https://evil.test", "content-type": "application/json" }, body: JSON.stringify(profile),
    }, env);
    expect(cross.status).toBe(403);
  });

  it("needs health consent for weigh-ins and stores only ciphertext", async () => {
    const s = await signIn();
    expect((await call(s, "PUT", "/me/weigh-ins/2026-12-10", { kg: 72.4 })).status).toBe(403);
    await grantHealth(s);
    expect((await call(s, "PUT", "/me/weigh-ins/2026-12-10", { kg: 72.4 })).status).toBe(204);
    expect((await call(s, "PUT", "/me/weigh-ins/2026-12-10", { kg: 72.1 })).status).toBe(204);
    expect((await call(s, "PUT", "/me/weigh-ins/2026-12-11", { kg: 71.9 })).status).toBe(204);
    const stored = raw("HEALTH_DB").prepare("SELECT value_enc FROM weigh_ins").all() as { value_enc: string }[];
    expect(stored).toHaveLength(2);
    for (const r of stored) expect(r.value_enc).toMatch(/^f1\./);
    // Ciphertext is base64url, so bare digits like "72" can show up by chance; a decimal point can't.
    expect(JSON.stringify(stored)).not.toMatch(/72\.1|71\.9|"kg"/);
    const list = (await (await call(s, "GET", "/me/weigh-ins?from=2026-12-01&to=2026-12-31")).json()) as { weighIns: unknown };
    expect(list.weighIns).toEqual([{ day: "2026-12-10", kg: 72.1 }, { day: "2026-12-11", kg: 71.9 }]);
    const auditMeta = raw("AUDIT_DB").prepare("SELECT meta_json FROM audit_events WHERE action LIKE 'health.%'").all();
    expect(JSON.stringify(auditMeta)).not.toContain("72");
  });

  it("blocks reads after consent is revoked but still lets the user delete", async () => {
    const s = await signIn();
    await grantHealth(s);
    await call(s, "PUT", "/me/weigh-ins/2026-12-10", { kg: 70 });
    await grantHealth(s, false);
    expect((await call(s, "GET", "/me/weigh-ins")).status).toBe(403);
    expect((await call(s, "DELETE", "/me/weigh-ins/2026-12-10")).status).toBe(204);
    expect(raw("HEALTH_DB").prepare("SELECT COUNT(*) AS n FROM weigh_ins").get()).toEqual({ n: 0 });
  });

  it("never shows one user's weigh-ins to another", async () => {
    const a = await signIn("a@example.com");
    const b = await signIn("b@example.com");
    await grantHealth(a);
    await grantHealth(b);
    await call(a, "PUT", "/me/weigh-ins/2026-12-10", { kg: 80 });
    const list = (await (await call(b, "GET", "/me/weigh-ins?from=2026-12-01&to=2026-12-31")).json()) as { weighIns: unknown[] };
    expect(list.weighIns).toEqual([]);
  });

  it("validates weigh-in input and range", async () => {
    const s = await signIn();
    await grantHealth(s);
    expect((await call(s, "PUT", "/me/weigh-ins/2026-13-01", { kg: 70 })).status).toBe(422);
    expect((await call(s, "PUT", "/me/weigh-ins/2026-12-10", { kg: 10 })).status).toBe(422);
    expect((await call(s, "PUT", "/me/weigh-ins/2999-01-01", { kg: 70 })).status).toBe(422);
    expect((await call(s, "GET", "/me/weigh-ins?from=2024-01-01&to=2026-01-01")).status).toBe(422);
  });

  it("saves meals eaten only after health consent, encrypted, and deletes them without consent", async () => {
    const s = await signIn();
    const day = { meals: [{ meal: "lunch", dishIds: ["pho_bo"], kcal: 520, protein: 32, carbs: 70, fiber: 4 }] };
    expect((await call(s, "PUT", "/me/meals/2026-12-10", day)).status).toBe(403);
    await grantHealth(s);
    expect((await call(s, "PUT", "/me/meals/2026-12-10", day)).status).toBe(204);
    expect((await call(s, "PUT", "/me/meals/2026-12-11", { meals: [] })).status).toBe(204);
    const stored = raw("HEALTH_DB").prepare("SELECT value_enc FROM meal_days").all() as { value_enc: string }[];
    expect(stored).toHaveLength(1);
    expect(stored[0]!.value_enc).toMatch(/^f1\./);
    expect(stored[0]!.value_enc).not.toContain("pho_bo");
    const list = (await (await call(s, "GET", "/me/meals?from=2026-12-01&to=2026-12-31")).json()) as { days: unknown };
    expect(list.days).toEqual([{ day: "2026-12-10", ...day }]);
    await call(s, "PUT", "/me/meals/2026-12-10", { meals: [] });
    expect(raw("HEALTH_DB").prepare("SELECT COUNT(*) AS n FROM meal_days").get()).toEqual({ n: 0 });
    await call(s, "PUT", "/me/meals/2026-12-10", day);
    await grantHealth(s, false);
    expect((await call(s, "GET", "/me/meals?from=2026-12-01&to=2026-12-31")).status).toBe(403);
    expect((await call(s, "DELETE", "/me/meals")).status).toBe(204);
    expect(raw("HEALTH_DB").prepare("SELECT COUNT(*) AS n FROM meal_days").get()).toEqual({ n: 0 });
  });

  it("keeps what was actually eaten (library dishes and typed-in entries) inside the encrypted blob", async () => {
    const s = await signIn();
    await grantHealth(s);
    const items = [
      { id: "pho_bo", name: "Phở bò", portion: 1.5, kcal: 780, protein: 48, carbs: 105, fiber: 6 },
      { name: "Trà sữa trân châu", portion: 1, kcal: 350, protein: 4, carbs: 60, fiber: 0 },
    ];
    const day = { meals: [{ meal: "breakfast", dishIds: ["pho_bo"], kcal: 1130, protein: 52, carbs: 165, fiber: 6, items }] };
    expect((await call(s, "PUT", "/me/meals/2026-12-10", day)).status).toBe(204);
    const stored = raw("HEALTH_DB").prepare("SELECT value_enc FROM meal_days").get() as { value_enc: string };
    expect(stored.value_enc).not.toContain("Trà sữa");
    const list = (await (await call(s, "GET", "/me/meals?from=2026-12-10&to=2026-12-10")).json()) as { days: unknown };
    expect(list.days).toEqual([{ day: "2026-12-10", ...day }]);
    const bad = (it: object) => call(s, "PUT", "/me/meals/2026-12-10", { meals: [{ ...day.meals[0], items: [it] }] });
    expect((await bad({ name: "", portion: 1, kcal: 1, protein: 0, carbs: 0, fiber: 0 })).status).toBe(422);
    expect((await bad({ name: "x".repeat(61), portion: 1, kcal: 1, protein: 0, carbs: 0, fiber: 0 })).status).toBe(422);
    expect((await bad({ name: "a", portion: 0, kcal: 1, protein: 0, carbs: 0, fiber: 0 })).status).toBe(422);
    expect((await bad({ name: "a", portion: 1, kcal: 1, protein: 0, carbs: 0, fiber: 0, note: "x" })).status).toBe(422);
  });

  it("validates meals and keeps them per user", async () => {
    const a = await signIn("a@example.com");
    const b = await signIn("b@example.com");
    await grantHealth(a);
    await grantHealth(b);
    const m = { meal: "dinner", dishIds: ["ca_kho"], kcal: 400, protein: 30, carbs: 40, fiber: 3 };
    expect((await call(a, "PUT", "/me/meals/2026-12-10", { meals: [m, m] })).status).toBe(422);
    expect((await call(a, "PUT", "/me/meals/2026-12-10", { meals: [{ ...m, meal: "brunch" }] })).status).toBe(422);
    expect((await call(a, "PUT", "/me/meals/2026-12-10", { meals: [{ ...m, kcal: -1 }] })).status).toBe(422);
    expect((await call(a, "PUT", "/me/meals/2026-12-10", { meals: [{ ...m, dishIds: ["<x>"] }] })).status).toBe(422);
    expect((await call(a, "GET", "/me/meals?from=2026-12-31&to=2026-12-01")).status).toBe(422);
    expect((await call(a, "PUT", "/me/meals/2026-12-10", { meals: [m] })).status).toBe(204);
    const other = (await (await call(b, "GET", "/me/meals?from=2026-12-01&to=2026-12-31")).json()) as { days: unknown[] };
    expect(other.days).toEqual([]);
  });

  it("fails closed when health storage is not configured", async () => {
    const s = await signIn();
    await grantHealth(s);
    delete env.HEALTH_KEK;
    expect((await call(s, "PUT", "/me/weigh-ins/2026-12-10", { kg: 70 })).status).toBe(503);
  });

  it("returns the week's menu with only the user's own or published recipes", async () => {
    const s = await signIn();
    const db = raw("DB");
    const userId = (db.prepare("SELECT id FROM users").get() as { id: string }).id;
    const now = Date.now();
    const recipe = db.prepare(
      "INSERT INTO recipes (id, slug, status, source, owner_id, title, steps_json, ingredients_json, macros_json, public, created_at, updated_at) VALUES (?, ?, ?, 'editor', ?, ?, '[]', '[]', ?, 0, ?, ?)",
    );
    recipe.run("r1", "ga-luoc", "published", null, "Gà luộc", '{"kcal":400}', now, now);
    recipe.run("r2", "draft-x", "draft", null, "Draft", '{"kcal":1}', now, now);
    db.prepare("INSERT INTO plans (id, user_id, week_start, targets_json, created_by, created_at) VALUES ('p1', ?, '2026-12-14', '{\"kcal\":1800}', 'code', ?)").run(userId, now);
    db.prepare("INSERT INTO menu_items (plan_id, day, meal, recipe_id) VALUES ('p1', 0, 'lunch', 'r1'), ('p1', 0, 'dinner', 'r2')").run();
    const res = await call(s, "GET", "/me/plans/2026-12-14");
    const plan = (await res.json()) as { items: { recipe: { slug: string } }[]; targets: unknown };
    expect(plan.targets).toEqual({ kcal: 1800 });
    expect(plan.items.map((i) => i.recipe.slug)).toEqual(["ga-luoc"]);
    expect((await call(s, "GET", "/me/plans/2026-12-15")).status).toBe(422);
    expect((await call(s, "GET", "/me/plans/2026-12-21")).status).toBe(404);
  });
});
