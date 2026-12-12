/**
 * Portion fitting: scale the dishes of one day so the totals land near the user's
 * calorie and protein targets, using portion sizes a person can actually serve
 * (steps of 0.25 between 0.5x and 2x by default). Pure and deterministic, so it runs
 * the same in the browser and in the API (the API re-checks totals it receives).
 */

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Dish {
  id: string;
  perServing: Macros;
}

export interface DayTarget {
  kcal: number;
  protein_g: number;
}

export interface FitOptions {
  min?: number;
  max?: number;
  step?: number;
  /** Allowed calorie error as a fraction of the target (default 0.05). */
  kcalTolerance?: number;
  /** Protein must reach at least this share of the target (default 0.95). */
  proteinFloor?: number;
}

export interface FitResult {
  factors: Record<string, number>;
  totals: Macros;
  withinTarget: boolean;
}

export function totalsFor(dishes: Dish[], factors: Record<string, number>): Macros {
  const t: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const d of dishes) {
    const f = factors[d.id] ?? 1;
    t.kcal += d.perServing.kcal * f;
    t.protein_g += d.perServing.protein_g * f;
    t.carbs_g += d.perServing.carbs_g * f;
    t.fat_g += d.perServing.fat_g * f;
  }
  return t;
}

export function fitPortions(dishes: Dish[], target: DayTarget, opts: FitOptions = {}): FitResult {
  const { min = 0.5, max = 2, step = 0.25, kcalTolerance = 0.05, proteinFloor = 0.95 } = opts;
  if (!(target.kcal > 0) || !(target.protein_g > 0)) throw new RangeError("Targets must be positive");
  if (new Set(dishes.map((d) => d.id)).size !== dishes.length) throw new RangeError("Dish ids must be unique");

  // Relative squared error; protein below target costs double, above target costs a little.
  const cost = (t: Macros) => {
    const k = (t.kcal - target.kcal) / target.kcal;
    const p = (t.protein_g - target.protein_g) / target.protein_g;
    return k * k + (p < 0 ? 2 * p * p : 0.25 * p * p);
  };

  const factors: Record<string, number> = Object.fromEntries(dishes.map((d) => [d.id, 1]));
  let best = cost(totalsFor(dishes, factors));

  // Greedy local search over discrete steps: move one dish by one step, or move one dish up
  // and another down (which shifts protein without changing calories much). Each accepted
  // move strictly lowers the cost and there are finitely many states, so the loop ends.
  const ids = dishes.map((d) => d.id);
  const ok = (f: number) => f >= min - 1e-9 && f <= max + 1e-9;
  const snap = (f: number) => Math.round(f / step) * step;
  for (;;) {
    const moves: Record<string, number>[] = [];
    for (const a of ids) {
      for (const da of [step, -step]) {
        const fa = snap(factors[a]! + da);
        if (!ok(fa)) continue;
        moves.push({ [a]: fa });
        for (const b of ids) {
          const fb = snap(factors[b]! - da);
          if (b !== a && ok(fb)) moves.push({ [a]: fa, [b]: fb });
        }
      }
    }
    let next: Record<string, number> | null = null;
    for (const m of moves) {
      const c = cost(totalsFor(dishes, { ...factors, ...m }));
      if (c < best - 1e-12) {
        best = c;
        next = m;
      }
    }
    if (!next) break;
    Object.assign(factors, next);
  }

  const totals = totalsFor(dishes, factors);
  const withinTarget =
    Math.abs(totals.kcal - target.kcal) <= target.kcal * kcalTolerance &&
    totals.protein_g >= target.protein_g * proteinFloor;
  return { factors, totals, withinTarget };
}

export interface IngredientLine {
  ingredientId: string;
  grams: number;
}

/** Scales ingredient amounts, rounding to the nearest 5 g (1 g under 20 g, e.g. spices). */
export function scaleIngredients(lines: IngredientLine[], factor: number): IngredientLine[] {
  return lines.map((l) => {
    const g = l.grams * factor;
    const unit = g < 20 ? 1 : 5;
    return { ingredientId: l.ingredientId, grams: Math.max(unit, Math.round(g / unit) * unit) };
  });
}
