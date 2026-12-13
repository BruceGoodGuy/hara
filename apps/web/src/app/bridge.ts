/**
 * Runs before hara-app.js. Gives the screens the hooks they call (targets, sign-in state, weigh-ins,
 * onboarding done), then loads the signed-in profile, consent and weigh-ins for the screens.
 * Weight is sent only after the health-data consent in #hconsent is given.
 */
import { weightTrend } from "@hara/core";
import {
  dailySeries, fromApi, loadProfile, loadWeighIns, localDay, logout, me, saveProfile, saveWeighIn, screenTargets,
  setHealthConsent, toApi, type ScreenProfile, type WeighIn,
} from "./account";

interface AppHandle {
  st: { prof: ScreenProfile; fresh: boolean; newb: boolean; scr: string; w: number; checked: boolean };
  render: () => void; toast: (m: string) => void; act: (a: string) => void;
}
const app = () => (globalThis as { haraApp?: AppHandle }).haraApp;
const year = () => new Date().getFullYear();
const today = () => localDay(new Date());
const device = () => document.getElementById("device")?.dataset ?? {};

let account = false;
let consent = false;
let asked = false;
let weightKg = 0;
let history: WeighIn[] = [];

async function keepWeight(kg: number) {
  if (!account || !(kg > 0)) return;
  if (!consent) {
    if (!asked) askConsent(kg);
    return;
  }
  const day = today();
  if (await saveWeighIn(day, kg)) {
    history = [...history.filter((w) => w.day !== day), { day, kg }];
    app()?.render();
  } else app()?.toast(device().weightError ?? "");
}

function askConsent(kg: number) {
  const d = document.getElementById("hconsent") as HTMLDialogElement | null;
  if (!d) return;
  asked = true;
  d.onclose = async () => {
    if (d.returnValue !== "yes") return;
    consent = await setHealthConsent(true);
    if (consent) await keepWeight(kg);
    else app()?.toast(device().weightError ?? "");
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
  const [saved, list] = await Promise.all([
    loadProfile(),
    consent ? loadWeighIns(localDay(new Date(Date.now() - 89 * 86_400_000)), today()) : Promise.resolve(null),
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
  a.render();
  if (a.st.scr === "today" && !a.st.checked) a.act("checkin");
})();
