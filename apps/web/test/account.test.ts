import { describe, expect, it } from "vitest";
import { computeTargets } from "@hara/core";
import { activityOf, dailySeries, fromApi, loadProfile, localDay, logout, me, requestAiDish, requestAiEstimate, saveMeals, saveProfile, saveWeighIn, screenTargets, signedIn, toApi, withdrawAndDelete, type ScreenProfile } from "../src/app/account";

const base: ScreenProfile = { age: 28, sex: "f", h: 160, w: 64, job: 0, train: 1, goal: "lose", lvl: 0, budget: 350000, avoid: ["ngò"], once: true };

describe("app account mapping", () => {
  it("maps the screens' profile to the API's profile", () => {
    expect(toApi(base, 2026)).toEqual({
      sex: "female", birthYear: 1998, heightCm: 160, activity: "sedentary_training", goal: "lose",
      cookingLevel: "beginner", budgetVnd: 350000, taste: { likes: [], avoids: ["ngò"] },
    });
    expect(toApi({ ...base, goal: "cut", lvl: 2, sex: "m" }, 2026)).toMatchObject({ goal: "cut_preserve", cookingLevel: "confident", sex: "male" });
  });

  it("reads a saved profile back without losing the API's answers", () => {
    for (const goal of ["lose", "cut", "keep", "muscle", "gain"]) {
      for (const [job, train] of [[0, 0], [0, 2], [1, 1], [2, 2]] as const) {
        const api = toApi({ ...base, goal, job, train }, 2026);
        const back = fromApi(api, base, 2026);
        expect(toApi(back, 2026)).toEqual(api);
        expect(back.w).toBe(base.w);
      }
    }
  });

  it("orders activity from least to most", () => {
    expect(activityOf(0, 0)).toBe("sedentary");
    expect(activityOf(0, 1)).toBe("sedentary_training");
    expect(activityOf(0, 3)).toBe("active");
    expect(activityOf(1, 0)).toBe("active");
    expect(activityOf(1, 2)).toBe("very_active");
    expect(activityOf(2, 0)).toBe("very_active");
  });

  it("shows targets from the shared calculation, never its own maths", () => {
    const t = computeTargets({ sex: "female", age: 28, heightCm: 160, weightKg: 64, activity: "sedentary_training", goal: "lose" });
    expect(screenTargets(base, 64, false)).toEqual({ k: t.kcal, p: t.proteinG, c: t.carbsG, f: t.fiberG, m: t.maintenanceKcal });
  });

  it("needs a weight, and shows maintenance when weight loss is ruled out", () => {
    expect(screenTargets(base, 0, false)).toBeNull();
    const keep = computeTargets({ sex: "female", age: 28, heightCm: 160, weightKg: 64, activity: "sedentary_training", goal: "maintain" });
    expect(screenTargets(base, 64, true)?.k).toBe(keep.kcal);
  });
});

describe("app account calls", () => {
  const fake = (status: number, body?: unknown) => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      return new Response(body === undefined ? null : JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { f, calls };
  };

  it("signs out with a same-origin POST", async () => {
    const ok = fake(204);
    expect(await logout(ok.f)).toBe(true);
    expect(ok.calls[0]?.[0]).toBe("/api/v1/auth/logout");
    expect(ok.calls[0]?.[1]?.method).toBe("POST");
    expect(await logout(fake(500).f)).toBe(false);
  });

  it("knows whether someone is signed in", async () => {
    expect(await signedIn(fake(200, {}).f)).toBe(true);
    expect(await signedIn(fake(401).f)).toBe(false);
  });

  it("loads and saves only the profile, same-origin", async () => {
    const api = toApi(base, 2026);
    expect(await loadProfile(fake(200, { profile: api }).f)).toEqual(api);
    expect(await loadProfile(fake(200, { profile: null }).f)).toBeNull();
    const put = fake(204);
    expect(await saveProfile(api, put.f)).toBe(true);
    const [url, init] = put.calls[0]!;
    expect(url).toBe("/api/v1/me/profile");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).not.toHaveProperty("weightKg");
    expect(await saveProfile(api, fake(422).f)).toBe(false);
  });
});

describe("weigh-ins", () => {
  it("draws one value per day, carrying the last weight forward", () => {
    const list = [
      { day: "2026-11-01", kg: 70 },
      { day: "2026-12-10", kg: 69.4 },
      { day: "2026-12-12", kg: 69 },
    ];
    const s = dailySeries(list, "2026-12-13", 5);
    expect(s).toEqual([70, 69.4, 69.4, 69, 69]);
    expect(dailySeries([{ day: "2026-12-12", kg: 69 }], "2026-12-13", 5)).toEqual([69, 69]);
  });

  it("uses the person's own calendar day", () => {
    expect(localDay(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
  });

  const recorder = (answer: (url: string, init?: RequestInit) => Response) => {
    const calls: string[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${String(init.body)}` : ""}`);
      return answer(url, init);
    }) as unknown as typeof fetch;
    return { f, calls };
  };

  it("sends only the rounded weight for the day", async () => {
    const r = recorder(() => new Response(null, { status: 204 }));
    expect(await saveWeighIn("2026-12-13", 69.44, r.f)).toBe(true);
    expect(r.calls).toEqual(['PUT /api/v1/me/weigh-ins/2026-12-13 {"kg":69.4}']);
  });

  it("sends the meals eaten for the day", async () => {
    const r = recorder(() => new Response(null, { status: 204 }));
    const meals = [{ meal: "lunch", dishIds: ["pho_bo"], kcal: 520, protein: 32, carbs: 70, fiber: 4 }];
    expect(await saveMeals("2026-12-13", meals, r.f)).toBe(true);
    expect(r.calls).toEqual([`PUT /api/v1/me/meals/2026-12-13 ${JSON.stringify({ meals })}`]);
  });

  it("asks for an AI dish with only a library dish id and reports problem codes", async () => {
    const ok = recorder(() => new Response(JSON.stringify({ dish: { id: "ai_x" } }), { status: 200 }));
    expect(await requestAiDish("pho_bo", ok.f)).toEqual({ dish: { id: "ai_x" } });
    expect(ok.calls).toEqual(['POST /api/v1/ai/dishes {"likeDishId":"pho_bo"}']);
    const full = recorder(() => new Response(JSON.stringify({ code: "quota_exceeded" }), { status: 429 }));
    expect(await requestAiDish("pho_bo", full.f)).toEqual({ error: "quota_exceeded" });
  });

  it("asks for an AI estimate with only the dish text", async () => {
    const ok = recorder(() => new Response(JSON.stringify({ estimate: { ai: true, kcal: 480, lines: [] } }), { status: 200 }));
    expect(await requestAiEstimate("1 tô bún bò", ok.f)).toEqual({ estimate: { ai: true, kcal: 480, lines: [] } });
    expect(ok.calls).toEqual(['POST /api/v1/ai/estimate {"text":"1 tô bún bò"}']);
    const bad = recorder(() => new Response(JSON.stringify({ code: "ai_unusable" }), { status: 502 }));
    expect(await requestAiEstimate("cái bàn", bad.f)).toEqual({ error: "ai_unusable" });
  });

  it("reads the health consent from the account", async () => {
    const on = recorder(() => new Response(JSON.stringify({ consents: [{ purpose: "health_data" }] }), { status: 200 }));
    expect(await me(on.f)).toEqual({ healthConsent: true, aiConsent: false });
    const off = recorder(() => new Response(JSON.stringify({ consents: [] }), { status: 200 }));
    expect(await me(off.f)).toEqual({ healthConsent: false, aiConsent: false });
    expect(await me(recorder(() => new Response(null, { status: 401 })).f)).toBeNull();
  });

  it("withdrawing deletes every saved weight and meal first, then revokes consent", async () => {
    const r = recorder((url, init) =>
      init?.method === "DELETE" ? new Response(null, { status: 204 })
        : init?.method === "PUT" ? new Response("{}", { status: 200 })
        : new Response(JSON.stringify({ weighIns: [{ day: "2026-12-12", kg: 69 }, { day: "2026-12-13", kg: 68.8 }] }), { status: 200 }));
    expect(await withdrawAndDelete(r.f, new Date(2026, 11, 13))).toBe(true);
    expect(r.calls).toEqual([
      "GET /api/v1/me/weigh-ins?from=2025-12-12&to=2026-12-13",
      "DELETE /api/v1/me/weigh-ins/2026-12-12",
      "DELETE /api/v1/me/weigh-ins/2026-12-13",
      "DELETE /api/v1/me/meals",
      'PUT /api/v1/consents/health_data {"granted":false}',
    ]);
  });

  it("keeps consent when a delete fails", async () => {
    const r = recorder((url, init) =>
      init?.method === "DELETE" ? new Response(null, { status: 503 })
        : new Response(JSON.stringify({ weighIns: [{ day: "2026-12-12", kg: 69 }] }), { status: 200 }));
    expect(await withdrawAndDelete(r.f, new Date(2026, 11, 13))).toBe(false);
    expect(r.calls.some((c) => c.includes("consents"))).toBe(false);
  });
});
