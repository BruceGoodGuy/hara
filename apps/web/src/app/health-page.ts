/** /app/du-lieu: consent status, give or withdraw consent, delete saved weights. */
import { loadWeighIns, localDay, me, setAiConsent, setHealthConsent, withdrawAndDelete } from "./account";

const root = document.getElementById("health");
if (root) {
  const $ = (id: string) => document.getElementById(id)!;
  const msg = (k: string) => root.dataset[k] ?? "";
  const show = async () => {
    const m = await me();
    $("hgrant").hidden = !m || m.healthConsent;
    $("hrevoke").hidden = !m?.healthConsent;
    $("hcount").hidden = !m?.healthConsent;
    $("hstate").textContent = !m ? msg("signin") : m.healthConsent ? msg("on") : msg("off");
    if (m?.healthConsent) {
      const now = new Date();
      const list = await loadWeighIns(localDay(new Date(now.getTime() - 366 * 86_400_000)), localDay(now));
      $("hcount").querySelector("strong")!.textContent = String(list?.length ?? 0);
    }
  };
  $("hgrant").addEventListener("click", async () => {
    if (!(await setHealthConsent(true))) $("hstate").textContent = msg("error");
    else await show();
  });
  $("hrevoke").addEventListener("click", async () => {
    const ok = await withdrawAndDelete();
    await show();
    $("hstate").textContent = ok ? msg("done") : msg("error");
  });
  void show();
}

/** Same page: the AI-processing consent (separate from health data). */
const ai = document.getElementById("aidata");
if (ai) {
  const $ = (id: string) => document.getElementById(id)!;
  const show = async () => {
    const m = await me();
    ai.hidden = !m;
    if (!m) return;
    $("agrant").hidden = m.aiConsent;
    $("arevoke").hidden = !m.aiConsent;
    $("astate").textContent = (m.aiConsent ? ai.dataset.on : ai.dataset.off) ?? "";
  };
  const set = (on: boolean) => async () => {
    if (!(await setAiConsent(on))) $("astate").textContent = ai.dataset.error ?? "";
    else await show();
  };
  $("agrant").addEventListener("click", set(true));
  $("arevoke").addEventListener("click", set(false));
  void show();
}
