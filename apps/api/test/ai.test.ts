import { generateKekSecret } from "@hara/crypto";
import { testD1 } from "@hara/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { emptyLedger, release, reserve, settle, type Ledger } from "@hara/core";
import { setDishWriter, checkDraft, setEstimator, checkEstimate } from "../src/routes/ai";
import { costVnd, type DishDraft } from "../src/ai/dish";

const ORIGIN = "https://hara.test";
const app = createApp();
let env: Record<string, unknown>;
let links: string[];
let calls: unknown[];
let next: DishDraft | null;
const ledgers = new Map<string, Ledger>();
function fakeQuota() {
  ledgers.clear();
  return {
    getByName(name: string) {
      const get = () => ledgers.get(name) ?? emptyLedger(Date.now());
      return {
        async reserve(r: { id: string; kind: "new_dish" | "other"; estimateVnd: number }, limits: never) {
          const out = reserve(get(), { ...r, now: Date.now() }, limits);
          ledgers.set(name, out.ledger);
          return out;
        },
        async settle(id: string, vnd: number) { ledgers.set(name, settle(get(), id, vnd, Date.now())); },
        async release(id: string) { ledgers.set(name, release(get(), id, Date.now())); },
      };
    },
  };
}
const good: DishDraft = {
  title_vi: "Cá kho tộ nhẹ", title_en: "Light clay-pot fish", minutes: 30,
  ingredients: [{ id: "rice_noodle", grams: 200 }, { id: "beef_lean", grams: 100 }],
  steps: [{ text: "Ướp thịt.", minutes: 10 }, { text: "Nấu chín.", minutes: null }],
};

beforeEach(() => {
  env = {
    APP_ENV: "local", APP_VERSION: "test", APP_ORIGIN: ORIGIN,
    DB: testD1("core"), AUDIT_DB: testD1("audit"), HEALTH_DB: testD1("health"),
    EMAIL_HASH_KEY: generateKekSecret(), PII_KEY: generateKekSecret(), HEALTH_KEK: generateKekSecret(),
    ANTHROPIC_API_KEY: "test-key", AI_BUDGET_VND: "100000", QUOTA: fakeQuota(),
  };
  calls = [];
  setDishWriter(async (_k, _u, req) => {
    calls.push(req);
    return { draft: next, costVnd: 600 };
  });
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


const grantAi = (s: { cookie: string }) => call(s, "PUT", "/consents/ai_processing", { granted: true });

describe("/v1/ai/dishes", () => {
  it("needs the AI consent, then returns a draft with numbers computed in code", async () => {
    next = good;
    const s = await signIn();
    expect((await call(s, "POST", "/ai/dishes", { likeDishId: "pho_bo" })).status).toBe(403);
    expect(calls).toHaveLength(0);
    await grantAi(s);
    const r = await call(s, "POST", "/ai/dishes", { likeDishId: "pho_bo", meal: "dinner" });
    expect(r.status).toBe(200);
    const { dish } = (await r.json()) as { dish: { id: string; ai: boolean; kcal: number; title: { vi: string }; lines: unknown[] } };
    expect(dish.ai).toBe(true);
    expect(dish.title.vi).toBe("Cá kho tộ nhẹ");
    expect(dish.kcal).toBeGreaterThan(200);
    expect(dish.lines).toHaveLength(2);
    expect(calls[0]).toMatchObject({ meal: "dinner", like: expect.arrayContaining(["rice_noodle", "beef_lean"]) });
    expect(JSON.stringify(calls[0])).not.toContain("example.com");
    const row = raw("DB").prepare("SELECT status, source, public, owner_id FROM recipes WHERE id = ?").get(dish.id) as Record<string, unknown>;
    expect(row).toMatchObject({ status: "draft", source: "ai", public: 0 });
    expect(row.owner_id).toBeTruthy();
  });

  it("is off until the API key is set, and stops at the trial cap", async () => {
    next = good;
    const s = await signIn();
    await grantAi(s);
    delete env.ANTHROPIC_API_KEY;
    expect((await call(s, "POST", "/ai/dishes", {})).status).toBe(503);
    env.ANTHROPIC_API_KEY = "k";
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await call(s, "POST", "/ai/dishes", {})).status);
    expect(codes).toContain(429);
    expect(codes[0]).toBe(200);
  });

  it("pauses when the app budget is zero and gives the reservation back", async () => {
    next = good;
    env.AI_BUDGET_VND = "0";
    const s = await signIn();
    await grantAi(s);
    expect((await call(s, "POST", "/ai/dishes", {})).status).toBe(429);
    expect(calls).toHaveLength(0);
    const user = [...ledgers.entries()].find(([k]) => k.startsWith("user:"))![1];
    expect(Object.keys(user.reservations)).toHaveLength(0);
  });

  it("rejects drafts with unknown or avoided ingredients, links or no steps", async () => {
    next = { ...good, ingredients: [{ id: "unicorn", grams: 100 }] };
    const s = await signIn();
    await grantAi(s);
    expect((await call(s, "POST", "/ai/dishes", {})).status).toBe(502);
    expect(checkDraft(good, ["beef_lean"])).toBeNull();
    expect(checkDraft({ ...good, title_vi: "Xem https://x.y" }, [])).toBeNull();
    expect(checkDraft({ ...good, steps: [] }, [])).toBeNull();
    expect(checkDraft({ ...good, ingredients: [{ id: "beef_lean", grams: 5000 }] }, [])).toBeNull();
    expect(checkDraft(good, [])!.nutrition.kcal).toBeGreaterThan(0);
  });

  it("prices tokens in VND", () => {
    expect(costVnd(1_000_000, 0)).toBe(104_000);
    expect(costVnd(2500, 800)).toBeLessThan(1500);
  });
});

describe("/v1/ai/estimate", () => {
  it("needs consent, sends only the dish text, and returns numbers computed in code", async () => {
    const texts: string[] = [];
    setEstimator(async (_k, _u, text) => {
      texts.push(text);
      return { draft: { is_food: true, ingredients: [{ id: "rice_noodle", grams: 200 }, { id: "beef_lean", grams: 80 }] }, costVnd: 300 };
    });
    const s = await signIn();
    expect((await call(s, "POST", "/ai/estimate", { text: "1 tô bún bò Huế" })).status).toBe(403);
    expect(texts).toHaveLength(0);
    await grantAi(s);
    const r = await call(s, "POST", "/ai/estimate", { text: "1 tô bún bò Huế" });
    expect(r.status).toBe(200);
    const b = (await r.json()) as { estimate: { ai: boolean; kcal: number; protein: number; lines: { id: string; grams: number }[] } };
    expect(texts).toEqual(["1 tô bún bò Huế"]);
    expect(b.estimate.ai).toBe(true);
    expect(b.estimate.lines.map((l) => l.id)).toEqual(["rice_noodle", "beef_lean"]);
    expect(b.estimate.kcal).toBeGreaterThan(0);
    expect(b.estimate.kcal).toBe(checkEstimate({ is_food: true, ingredients: [{ id: "rice_noodle", grams: 200 }, { id: "beef_lean", grams: 80 }] })!.nutrition.kcal);
    expect([...ledgers.values()].every((l) => Object.keys(l.reservations).length === 0)).toBe(true);
  });

  it("rejects empty or link text, non-food and unknown ingredients", async () => {
    setEstimator(async () => ({ draft: { is_food: false, ingredients: [] }, costVnd: 100 }));
    const s = await signIn();
    await grantAi(s);
    expect((await call(s, "POST", "/ai/estimate", { text: "" })).status).toBe(422);
    expect((await call(s, "POST", "/ai/estimate", { text: "see https://x.y" })).status).toBe(422);
    expect((await call(s, "POST", "/ai/estimate", { text: "cái bàn" })).status).toBe(502);
    expect(checkEstimate({ is_food: true, ingredients: [{ id: "nope", grams: 10 }] })).toBeNull();
    expect(checkEstimate({ is_food: true, ingredients: [{ id: "beef_lean", grams: 0 }] })).toBeNull();
  });

  it("pauses when the app budget is zero", async () => {
    setEstimator(async () => ({ draft: { is_food: true, ingredients: [{ id: "beef_lean", grams: 100 }] }, costVnd: 100 }));
    env.AI_BUDGET_VND = "0";
    const s = await signIn();
    await grantAi(s);
    expect((await call(s, "POST", "/ai/estimate", { text: "bò bít tết" })).status).toBe(429);
  });
});
