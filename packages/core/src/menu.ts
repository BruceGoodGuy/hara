/**
 * Weekly menu: picks library dishes for 7 days and scales their portions so each day
 * lands near the calorie and protein targets. Pure and deterministic: the same input and
 * seed give the same week, so it runs in the browser and in the API alike.
 *
 * Defaults below were chosen by AI and still need the owner's review:
 * - Meals: breakfast, lunch, dinner; a snack is added when the day's target is 2,400 kcal
 *   or more, because three meals at up to 2x portions rarely reach it.
 * - Lunch and dinner are either a one-bowl dish, or a main + soup or side + rice.
 * - "Cook once for two meals": dinner is cooked with extra servings and the extra is
 *   next day's lunch. Each meal keeps its own portion, so the split is not 50/50.
 * - A main or one-bowl dish is not repeated within the week while the pool allows.
 */
import { CONDITION_FLAGS, type NutrientFlag } from "./recipes";
import { fitPortions, type Dish as FitDish, type DayTarget, type Macros } from "./portions";

export type MenuMeal = "breakfast" | "lunch" | "dinner" | "snack";
export type MenuDishKind = "one" | "main" | "soup" | "side" | "starch" | "snack";
export type Condition = keyof typeof CONDITION_FLAGS;

export interface MenuDish {
  id: string;
  kind: MenuDishKind;
  meals: readonly MenuMeal[];
  perServing: Macros;
  flags: readonly NutrientFlag[];
}

export interface WeekInput {
  dishes: readonly MenuDish[];
  target: DayTarget;
  conditions?: readonly Condition[];
  cookOnce?: boolean;
  /** Any integer; a new seed gives a new week. */
  seed: number;
}

export interface MenuItem {
  dishId: string;
  /** Servings eaten at this meal (0.5 to 2 in steps of 0.25). */
  portion: number;
  macros: Macros;
  /** Set on lunch items that are yesterday's dinner, cooked once for two meals. */
  leftover?: true;
  /** Set on dinner items cooked once for two meals: servings to cook in total. */
  cookServings?: number;
}

export interface MenuDay {
  meals: { meal: MenuMeal; items: MenuItem[] }[];
  totals: Macros;
  withinTarget: boolean;
}

export interface WeekMenu {
  days: MenuDay[];
  avoidedFlags: NutrientFlag[];
}

export const SNACK_FROM_KCAL = 2400;
const CANDIDATES_PER_DAY = 24;

export class MenuError extends Error {
  constructor(public readonly code: "not_enough_dishes", message: string) {
    super(message);
    this.name = "MenuError";
  }
}

/** mulberry32: small seeded PRNG, good enough for picking dishes. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pick = (list: MenuDish[]) => MenuDish;

/** Dishes for one meal, or null when the pool cannot fill any template. */
function composeMeal(meal: MenuMeal, pool: MenuDish[], pick: Pick, rand: () => number, used: Set<string>): MenuDish[] | null {
  const of = (kind: MenuDishKind) => pool.filter((d) => d.kind === kind && d.meals.includes(meal));
  const fresh = (list: MenuDish[]) => {
    const unused = list.filter((d) => !used.has(d.id));
    return unused.length > 0 ? unused : list;
  };
  const one = fresh(of("one"));
  const main = fresh(of("main"));
  // When one kind has run out of unused dishes but the other has not, use the other.
  const hasNew = (list: MenuDish[]) => list.some((d) => !used.has(d.id));
  const preferOne = hasNew(one) || !hasNew(main);
  const preferMain = hasNew(main) || !hasNew(one);
  const templates = build(preferOne, preferMain);
  const pickFrom = templates.length ? templates : build(true, true);
  if (pickFrom.length === 0) return null;
  return pickFrom[Math.floor(rand() * pickFrom.length)]!();

  function build(oneOk: boolean, mainOk: boolean): (() => MenuDish[])[] {
  const extra = [...of("soup"), ...of("side")];
  const starch = of("starch");
  const snack = of("snack");

  const templates: (() => MenuDish[])[] = [];
  if (meal === "snack") {
    if (snack.length) templates.push(() => [pick(snack)]);
  } else if (meal === "breakfast") {
    if (one.length && oneOk) templates.push(() => [pick(one)], () => [pick(one)]);
    if (main.length && starch.length && mainOk) templates.push(() => [pick(main), pick(starch)]);
    if (snack.length >= 2) templates.push(() => {
      const a = pick(snack);
      const rest = snack.filter((d) => d.id !== a.id);
      return [a, pick(rest)];
    });
  } else {
    if (one.length && oneOk) templates.push(() => [pick(one)], () => [pick(one)]);
    if (main.length && extra.length && starch.length && mainOk) {
      const rice = () => [pick(main), pick(extra), pick(starch)];
      templates.push(rice, rice, rice);
    }
  }
  return templates;
  }
}

const scale = (m: Macros, f: number): Macros => ({
  kcal: Math.round(m.kcal * f),
  protein_g: Math.round(m.protein_g * f * 10) / 10,
  carbs_g: Math.round(m.carbs_g * f * 10) / 10,
  fat_g: Math.round(m.fat_g * f * 10) / 10,
});

/** Lower is better: relative calorie error plus a heavier cost for missing protein. */
function score(t: Macros, target: DayTarget): number {
  const k = Math.abs(t.kcal - target.kcal) / target.kcal;
  const p = Math.max(0, target.protein_g - t.protein_g) / target.protein_g;
  return k + 2 * p;
}

/**
 * Share of the day's calories and protein each meal aims for. Chosen by AI as a planning
 * default (not a health rule) so no meal swallows the day; owner to review.
 */
export const MEAL_SHARE: Record<"3" | "4", Partial<Record<MenuMeal, number>>> = {
  "3": { breakfast: 0.25, lunch: 0.35, dinner: 0.4 },
  "4": { breakfast: 0.22, lunch: 0.3, dinner: 0.33, snack: 0.15 },
};
/** A meal may drift this far (as a share of the day) from its aim before it costs. */
const SHARE_SLACK = 0.08;

const sharesFor = (plan: Map<MenuMeal, MenuDish[]>) => MEAL_SHARE[plan.has("snack") ? "4" : "3"];

/** Fits each meal to its share of the day, so portions stay balanced across meals. */
function fitByMeal(plan: Map<MenuMeal, MenuDish[]>, target: DayTarget): ReturnType<typeof fitPortions> {
  const shares = sharesFor(plan);
  const factors: Record<string, number> = {};
  const totals: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const [meal, dishes] of plan) {
    const share = shares[meal] ?? 1 / plan.size;
    const mealDishes = dishes.map((d) => ({ id: `${meal}:${d.id}`, perServing: d.perServing }));
    const fit = fitPortions(mealDishes, { kcal: target.kcal * share, protein_g: target.protein_g * share });
    Object.assign(factors, fit.factors);
    for (const k of ["kcal", "protein_g", "carbs_g", "fat_g"] as const) totals[k] += fit.totals[k];
  }
  const withinTarget = Math.abs(totals.kcal - target.kcal) <= target.kcal * 0.05 && totals.protein_g >= target.protein_g * 0.95;
  return { factors, totals, withinTarget };
}

/** Extra cost when a meal's calories sit outside its share of the day. */
function balancePenalty(plan: Map<MenuMeal, MenuDish[]>, factors: Record<string, number>, target: DayTarget): number {
  const shares = sharesFor(plan);
  let p = 0;
  for (const [meal, dishes] of plan) {
    const kcal = dishes.reduce((s, d) => s + d.perServing.kcal * (factors[`${meal}:${d.id}`] ?? 1), 0);
    const off = Math.abs(kcal / target.kcal - (shares[meal] ?? 1 / plan.size)) - SHARE_SLACK;
    if (off > 0) p += 3 * off;
  }
  return p;
}

export function planWeek(input: WeekInput): WeekMenu {
  const { target, cookOnce = true } = input;
  if (!(target.kcal > 0) || !(target.protein_g > 0)) throw new RangeError("Targets must be positive");
  const avoidedFlags = [...new Set((input.conditions ?? []).map((c) => CONDITION_FLAGS[c]))];
  const pool = input.dishes.filter((d) => !d.flags.some((f) => avoidedFlags.includes(f)));
  const rand = rng(input.seed);
  const pick: Pick = (list) => list[Math.floor(rand() * list.length)]!;
  const meals: MenuMeal[] = ["breakfast", "lunch", "dinner"];
  if (target.kcal >= SNACK_FROM_KCAL) meals.push("snack");

  const used = new Set<string>();
  const days: MenuDay[] = [];
  let carried: MenuDish[] | null = null;

  for (let day = 0; day < 7; day++) {
    let best: { dishes: Map<MenuMeal, MenuDish[]>; fit: ReturnType<typeof fitPortions>; s: number } | null = null;
    for (let i = 0; i < CANDIDATES_PER_DAY; i++) {
      const plan = new Map<MenuMeal, MenuDish[]>();
      const taken = new Set(used);
      for (const meal of meals) {
        const dishes = meal === "lunch" && carried ? carried : composeMeal(meal, pool, pick, rand, taken);
        if (!dishes) throw new MenuError("not_enough_dishes", `No dishes left for ${meal}`);
        for (const d of dishes) if (d.kind === "one" || d.kind === "main") taken.add(d.id);
        plan.set(meal, dishes);
      }
      const fitDishes: FitDish[] = [];
      for (const [meal, dishes] of plan) {
        for (const d of dishes) fitDishes.push({ id: `${meal}:${d.id}`, perServing: d.perServing });
      }
      // The same dish twice in one meal (two snacks) is impossible by construction; across
      // meals the meal prefix keeps keys unique.
      // Two fits: the whole day at once (closest to target) and meal by meal (most even).
      // Keep whichever scores better once uneven meals are charged for.
      const fits = [fitPortions(fitDishes, target), fitByMeal(plan, target)].map((f) => ({
        f,
        s: score(f.totals, target) + balancePenalty(plan, f.factors, target),
      }));
      const { f: fit, s } = fits[0]!.f.withinTarget === fits[1]!.f.withinTarget ? (fits[0]!.s <= fits[1]!.s ? fits[0]! : fits[1]!) : fits[0]!.f.withinTarget ? fits[0]! : fits[1]!;
      if (!best || (fit.withinTarget && !best.fit.withinTarget) || (fit.withinTarget === best.fit.withinTarget && s < best.s)) {
        best = { dishes: plan, fit, s };
      }
    }
    const chosen = best!;
    for (const [meal, dishes] of chosen.dishes) {
      if (meal === "lunch" && carried) continue;
      for (const d of dishes) if (d.kind === "one" || d.kind === "main") used.add(d.id);
    }
    const menuDay: MenuDay = {
      meals: meals.map((meal) => ({
        meal,
        items: chosen.dishes.get(meal)!.map((d) => {
          const portion = chosen.fit.factors[`${meal}:${d.id}`]!;
          const item: MenuItem = { dishId: d.id, portion, macros: scale(d.perServing, portion) };
          if (meal === "lunch" && carried) item.leftover = true;
          return item;
        }),
      })),
      totals: scale(chosen.fit.totals, 1),
      withinTarget: chosen.fit.withinTarget,
    };
    days.push(menuDay);
    carried = cookOnce && day < 6 ? chosen.dishes.get("dinner")! : null;
  }

  // Cook once for two meals: dinner servings to cook = tonight's portion + tomorrow's lunch.
  if (cookOnce) {
    for (let day = 0; day < 6; day++) {
      const dinner = days[day]!.meals.find((m) => m.meal === "dinner")!.items;
      const lunch = days[day + 1]!.meals.find((m) => m.meal === "lunch")!.items;
      dinner.forEach((item, i) => {
        item.cookServings = item.portion + lunch[i]!.portion;
      });
    }
  }
  return { days, avoidedFlags };
}
