/**
 * Runs before hara-app.js. Gives the screens the hooks they call (targets, sign-in state, weigh-ins,
 * onboarding done), then loads the signed-in profile, consent and weigh-ins for the screens.
 * Weight and meals marked eaten are sent only after the health-data consent in #hconsent is given.
 * The week's menu seed is kept on this device so the menu (and what was eaten) stays the same on reload.
 */
import { weightTrend } from "@hara/core";
import {
  dailySeries, fromApi, loadMeals, loadProfile, loadWeighIns, localDay, logout, me, requestAiDish, saveMeals,
  requestAiEstimate, saveProfile, saveWeighIn, screenTargets, setAiConsent, setHealthConsent, toApi, type AiDish, type ScreenProfile,
  type WeighIn,
} from "./account";
import { eatenMeals, restoreEaten, type RealDay, type Swaps } from "./real-week";

interface AppHandle {
  st: { prof: ScreenProfile; fresh: boolean; newb: boolean; scr: string; w: number; checked: boolean; ate?: string[]; swap?: Swaps };
  render: () => void; toast: (m: string) => void; act: (a: string) => void; today: () => RealDay | undefined;
  go: (s: string) => void;
}
const app = () => (globalThis as { haraApp?: AppHandle }).haraApp;
const year = () => new Date().getFullYear();
const today = () => localDay(new Date());
const device = () => document.getElementById("device")?.dataset ?? {};

let account = false;
let consent = false;
let aiConsent = false;
let aiBusy = false;
/** AI dishes written this session; their text is model output, so it is escaped before the screens see it. */
const aiDishes = new Map<string, AiDish>();
const esc = (t: string) => t.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
let asked = false;
let weightKg = 0;
let history: WeighIn[] = [];

// ---------- AI dishes ----------
async function askAiDish(likeId: string) {
  const a = app();
  if (!a || aiBusy) return;
  if (!account) return a.toast(device().aiSignin ?? "");
  if (!aiConsent) {
    const d = document.getElementById("aiconsent") as HTMLDialogElement | null;
    if (!d) return;
    d.onclose = async () => {
      if (d.returnValue !== "yes") return;
      aiConsent = await setAiConsent(true);
      if (aiConsent) await askAiDish(likeId);
      else a.toast(device().aiError ?? "");
    };
    d.showModal();
    return;
  }
  aiBusy = true;
  a.toast(device().aiWorking ?? "");
  const r = await requestAiDish(likeId);
  aiBusy = false;
  if ("error" in r) return a.toast((r.error === "quota_exceeded" ? device().aiQuota : r.error === "not_configured" ? device().aiOff : device().aiError) ?? "");
  aiDishes.set(r.dish.id, r.dish);
  (a.st as { rr?: unknown }).rr = { id: r.dish.id, s: 1 };
  a.go("rrec");
}

/** Turns on AI consent through the same dialog as AI dishes; true once it is on. */
function askAiConsent(): Promise<boolean> {
  if (aiConsent) return Promise.resolve(true);
  const d = document.getElementById("aiconsent") as HTMLDialogElement | null;
  if (!d) return Promise.resolve(false);
  return new Promise((done) => {
    d.onclose = async () => {
      if (d.returnValue !== "yes") return done(false);
      aiConsent = await setAiConsent(true);
      done(aiConsent);
    };
    d.showModal();
  });
}

/** AI estimate for a typed-in dish. Ingredient names come from the library, numbers from packages/core. */
async function estimate(text: string) {
  const t = device();
  if (!account) return { error: t.aiSignin ?? "" };
  if (!(await askAiConsent())) return { error: "" };
  const r = await requestAiEstimate(text);
  if ("error" in r) {
    const e = r.error === "quota_exceeded" ? t.aiQuota : r.error === "not_configured" ? t.aiOff : r.error === "ai_unusable" ? t.aiEstimateUnusable : t.aiError;
    return { error: e ?? "" };
  }
  const lang = document.documentElement.lang === "en" ? "en" : "vi";
  const e = r.estimate;
  return { kcal: e.kcal, protein: e.protein, carbs: e.carbs, fiber: e.fiber, lines: e.lines.map((l) => `${esc(lang === "en" ? l.en : l.vi)} ${Math.round(l.grams)} g`).join(", ") };
}

function aiRecipe(id: string, servings: number) {
  const d = aiDishes.get(id);
  if (!d) return null;
  const s = servings > 0 ? servings : 1;
  const lang = document.documentElement.lang === "en" ? "en" : "vi";
  return {
    id, ai: true, reviewed: false, servings: s, minutes: d.minutes,
    title: esc(lang === "en" ? d.title.en : d.title.vi),
    kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat,
    lines: d.lines.map((l) => ({ vi: esc(l.vi), en: esc(l.en), grams: Math.round(l.grams * s) })),
    steps: d.steps.map((x) => ({ text: esc(x.text), ...(x.minutes ? { minutes: x.minutes } : {}) })),
  };
}

// ---------- week seed (not personal: a random number per week) ----------
const WEEK_KEY = "hara-week";
const monday = () => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return localDay(d);
};
function storedSeed(): number | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(WEEK_KEY) ?? "null") as { week?: string; seed?: number } | null;
    return v?.week === monday() && Number.isInteger(v.seed) && v.seed! > 0 ? v.seed : undefined;
  } catch {
    return undefined;
  }
}
function keepSeed(seed: number) {
  try {
    localStorage.setItem(WEEK_KEY, JSON.stringify({ week: monday(), seed }));
  } catch {
    /* private mode: the menu just changes on reload */
  }
}

async function keepMeals(day: RealDay | undefined, eaten: readonly string[], swaps: Swaps = {}) {
  if (!account) return;
  if (!consent) {
    if (!asked) askConsent(() => keepMeals(day, eaten, swaps));
    return;
  }
  if (!(await saveMeals(today(), eatenMeals(day, eaten, swaps)))) app()?.toast(device().mealsError ?? "");
}

async function keepWeight(kg: number) {
  if (!account || !(kg > 0)) return;
  if (!consent) {
    if (!asked) askConsent(() => keepWeight(kg));
    return;
  }
  const day = today();
  if (await saveWeighIn(day, kg)) {
    history = [...history.filter((w) => w.day !== day), { day, kg }];
    app()?.render();
  } else app()?.toast(device().weightError ?? "");
}

function askConsent(then: () => Promise<void>) {
  const d = document.getElementById("hconsent") as HTMLDialogElement | null;
  if (!d) return;
  asked = true;
  d.onclose = async () => {
    if (d.returnValue !== "yes") return;
    consent = await setHealthConsent(true);
    if (consent) {
      await then();
      app()?.render();
    } else app()?.toast(device().weightError ?? "");
  };
  d.showModal();
}

(globalThis as { haraHooks?: unknown }).haraHooks = {
  signedIn: () => account,
  openHealth: () => location.assign("/app/du-lieu"),
  logout: () => {
    void logout().then((ok) => {
      if (ok) location.assign("/");
      else app()?.toast(device().saveError ?? "");
    });
  },
  mealsKept: () => account && consent,
  seed: () => {
    const s = storedSeed();
    if (s) return s;
    const n = crypto.getRandomValues(new Uint32Array(1))[0]! || 1;
    keepSeed(n);
    return n;
  },
  reseed: (n: number) => keepSeed(n),
  ate: (day: RealDay | undefined, eaten: string[], swaps?: Swaps) => void keepMeals(day, eaten, swaps),
  aiDish: (likeId: string) => void askAiDish(likeId),
  aiRecipe,
  estimate,
  aiIngredientsEn: (id: string) => aiDishes.get(id)?.lines.map((l) => l.en) ?? null,
  targets: (p: ScreenProfile, _w: number, blocked: boolean) => screenTargets(p, weightKg, blocked),
  count: () => history.filter((w) => w.day > localDay(new Date(Date.now() - 28 * 86_400_000))).length,
  weights: () => (history.length >= 2 ? dailySeries(history, today()) : undefined),
  trend: (a: number[]) => weightTrend(a),
  weighed: (w: number) => {
    weightKg = w;
    void keepWeight(w);
  },
  profileDone: (p: ScreenProfile) => {
    weightKg = p.w;
    if (!account) return;
    void saveProfile(toApi(p, year())).then((ok) => {
      if (!ok) app()?.toast(device().saveError ?? "");
      return keepWeight(p.w);
    });
  },
};

void (async () => {
  const m = await me();
  if (!m) return;
  account = true;
  consent = m.healthConsent;
  aiConsent = m.aiConsent;
  const [saved, list, meals] = await Promise.all([
    loadProfile(),
    consent ? loadWeighIns(localDay(new Date(Date.now() - 89 * 86_400_000)), today()) : Promise.resolve(null),
    consent ? loadMeals(today(), today()) : Promise.resolve(null),
  ]);
  history = list ?? [];
  const a = app();
  if (!a) return;
  if (!saved) {
    // Signed in but not set up yet: start onboarding instead of showing sample data.
    if (a.st.scr === "today") location.hash = "ob";
    else a.render();
    return;
  }
  a.st.prof = fromApi(saved, a.st.prof, year());
  a.st.fresh = true;
  a.st.newb = a.st.prof.lvl === 0;
  const last = [...history].sort((x, y) => x.day.localeCompare(y.day)).at(-1);
  if (last) {
    weightKg = a.st.w = a.st.prof.w = last.kg;
    a.st.checked = last.day === today();
  }
  const eaten = meals?.find((d) => d.day === today())?.meals;
  if (eaten?.length) {
    const r = restoreEaten(a.today(), eaten);
    a.st.ate = r.ate;
    a.st.swap = r.swaps;
  }
  a.render();
  if (a.st.scr === "today" && !a.st.checked) a.act("checkin");
})();
