/** /app/du-lieu: consent status, give or withdraw consent, delete saved weights. */
import { loadWeighIns, localDay, me, setHealthConsent, withdrawAndDelete } from "./account";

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
