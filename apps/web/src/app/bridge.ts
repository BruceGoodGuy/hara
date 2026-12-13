/**
 * Runs before hara-app.js. Gives the screens the hooks they call (targets, sign-in state, onboarding
 * done), then loads the signed-in profile and hands it to the screens once they exist.
 */
import { fromApi, loadProfile, saveProfile, screenTargets, signedIn, toApi, type ScreenProfile } from "./account";

interface AppHandle {
  st: { prof: ScreenProfile; fresh: boolean; newb: boolean; scr: string };
  render: () => void; toast: (m: string) => void; act: (a: string) => void;
}
const app = () => (globalThis as { haraApp?: AppHandle }).haraApp;
const year = () => new Date().getFullYear();
let account = false;
// Weight is asked each visit and kept in memory only, until saving weigh-ins has its consent screen.
let weightKg = 0;

(globalThis as { haraHooks?: unknown }).haraHooks = {
  signedIn: () => account,
  targets: (p: ScreenProfile, _w: number, blocked: boolean) => screenTargets(p, weightKg, blocked),
  weighed: (w: number) => { weightKg = w; },
  profileDone: (p: ScreenProfile) => {
    weightKg = p.w;
    if (!account) return;
    void saveProfile(toApi(p, year())).then((ok) => {
      if (!ok) app()?.toast(document.getElementById("device")?.dataset.saveError ?? "");
    });
  },
};

void (async () => {
  account = await signedIn();
  if (!account) return;
  const saved = await loadProfile();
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
  a.render();
  if (a.st.scr === "today") a.act("checkin");
})();
