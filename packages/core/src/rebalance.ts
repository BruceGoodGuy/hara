/**
 * Rebalancing the rest of a day after a meal went off plan (eaten out, swapped, adjusted).
 * Pure and deterministic, so the same day always gives the same suggestion.
 *
 * Two ways, both touching only meals not eaten yet:
 * - "portions": keep the dishes, move each portion in 0.25 steps between 0.5x and 2x.
 * - "swap": replace dishes with library dishes of the same kind for the same meal, then fit portions.
 * The score weighs the kcal gap, a protein shortfall more than a surplus, and how much the plan
 * changes, so small fixes beat big ones. These weights were chosen by AI and need the owner's review.
 */
import { CONDITION_FLAGS } from "./recipes";
import type { Condition, MenuDish, MenuMeal } from "./menu";

export interface PlanItem { dishId: string; portion: number }
export interface PlanMeal { meal: MenuMeal; items: PlanItem[] }
export interface DayNeed { kcal: number; protein_g: number }
export type RebalanceMode = "portions" | "swap";

const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const r1 = (x: number) => Math.round(x * 10) / 10;

/** kcal and protein of these meals. */
export function planTotals(meals: readonly PlanMeal[], byId: ReadonlyMap<string, MenuDish>): DayNeed {
  let kcal = 0;
  let protein_g = 0;
  for (const m of meals)
    for (const it of m.items) {
      const d = byId.get(it.dishId);
      if (!d) continue;
      kcal += d.perServing.kcal * it.portion;
      protein_g += d.perServing.protein_g * it.portion;
    }
  return { kcal: r1(kcal), protein_g: r1(protein_g) };
}

/**
 * Gap of the whole day against the target once the remaining meals are eaten as planned:
 * positive kcal is a surplus, negative protein is a shortfall.
 */
export function dayGap(eaten: DayNeed, remaining: DayNeed, target: DayNeed): DayNeed {
  return { kcal: Math.round(eaten.kcal + remaining.kcal - target.kcal), protein_g: Math.round(eaten.protein_g + remaining.protein_g - target.protein_g) };
}

/** Whether the gap is worth a gentle note: 150 kcal or 8% of the target either way, or 10 g protein short. */
export function gapMatters(gap: DayNeed, target: DayNeed): boolean {
  return Math.abs(gap.kcal) >= Math.max(150, target.kcal * 0.08) || gap.protein_g <= -10;
}

function score(t: DayNeed, need: DayNeed, change: number): number {
  const dk = Math.abs(t.kcal - need.kcal) / 50;
  const dp = t.protein_g < need.protein_g ? (need.protein_g - t.protein_g) / 3 : (t.protein_g - need.protein_g) / 15;
  return dk + dp + change;
}

/**
 * New plan for the remaining meals so they cover `need` (target minus what was eaten), or null when
 * nothing remains. Always returns the best it found, which may still leave a gap.
 */
export function rebalance(
  remaining: readonly PlanMeal[],
  need: DayNeed,
  mode: RebalanceMode,
  dishes: readonly MenuDish[],
  conditions: readonly Condition[] = [],
): PlanMeal[] | null {
  if (!remaining.some((m) => m.items.length)) return null;
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const avoided = new Set(conditions.map((c) => CONDITION_FLAGS[c]));
  const plan = remaining.map((m) => ({ meal: m.meal, items: m.items.map((i) => ({ ...i })) }));
  const orig = remaining.map((m) => m.items.map((i) => ({ ...i })));
  const used = new Set(remaining.flatMap((m) => m.items.map((i) => i.dishId)));

  const changeOf = (mi: number, ii: number, it: PlanItem) => {
    const o = orig[mi]![ii]!;
    return (o.dishId === it.dishId ? 0 : 1.5) + Math.abs(it.portion - o.portion) * 0.6;
  };
  const totalChange = () => plan.reduce((s, m, mi) => s + m.items.reduce((a, it, ii) => a + changeOf(mi, ii, it), 0), 0);
  const current = () => score(planTotals(plan, byId), need, totalChange());

  const candidates = (meal: MenuMeal, dishId: string): string[] => {
    if (mode === "portions") return [dishId];
    const kind = byId.get(dishId)?.kind;
    const pool = dishes.filter((d) => d.kind === kind && d.meals.includes(meal) && !d.flags.some((f) => avoided.has(f)));
    return [dishId, ...pool.map((d) => d.id).filter((id) => id !== dishId)];
  };

  let best = current();
  for (let round = 0; round < 4; round++) {
    let improved = false;
    plan.forEach((m, mi) =>
      m.items.forEach((it, ii) => {
        const keep = { ...it };
        let pick = keep;
        for (const id of candidates(m.meal, keep.dishId)) {
          if (id !== keep.dishId && id !== orig[mi]![ii]!.dishId && used.has(id)) continue;
          for (const p of PORTIONS) {
            m.items[ii] = { dishId: id, portion: p };
            const s = current();
            if (s < best - 1e-9) { best = s; pick = { dishId: id, portion: p }; improved = true; }
          }
        }
        m.items[ii] = pick;
        if (pick.dishId !== keep.dishId) { used.delete(keep.dishId); used.add(pick.dishId); }
      }),
    );
    if (!improved) break;
  }
  return plan;
}
