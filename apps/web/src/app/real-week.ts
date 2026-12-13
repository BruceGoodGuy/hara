// Real data for the /app screens: the week from the @hara/core planner and the 153-dish library.
// Everything runs in the browser. Nothing is stored or sent, so health conditions never leave the device.
import { MenuError, planWeek, scaleIngredients, type Condition, type MenuMeal } from "@hara/core";
import { dishes, ingredientById, menuDishes, type LibraryDish } from "@hara/library";

const byId = new Map<string, LibraryDish>(dishes.map((d) => [d.id, d]));

/** Prototype health keys (st.med.c) that the planner understands. Others do not change the menu. */
const MED_TO_CONDITION: Record<string, Condition> = { bp: "hypertension", dm: "diabetes", gout: "gout" };

export interface RealItem {
  id: string;
  title: string;
  portion: number;
  kcal: number;
  protein: number;
  carbs: number;
  fiber: number;
  /** Eaten from last night's cooking. */
  leftover: boolean;
  /** Servings to cook now (tonight plus tomorrow's lunch when cooking once). */
  cookServings?: number;
}
export interface RealDay {
  meals: { meal: MenuMeal; items: RealItem[] }[];
  kcal: number;
  protein: number;
  withinTarget: boolean;
}
export interface RealWeek {
  days: RealDay[];
  /** Conditions the planner kept dishes away from. */
  avoided: Condition[];
}

export const conditionsFromMed = (keys: readonly string[]): Condition[] =>
  [...new Set(keys.map((k) => MED_TO_CONDITION[k]).filter((c): c is Condition => !!c))];

/** The week for these targets, or null when the targets are out of range or the library runs short. */
export function realWeek(kcal: number, protein: number, seed: number, conditions: Condition[] = []): RealWeek | null {
  if (!(kcal >= 1200 && kcal <= 5000) || !(protein >= 40 && protein <= 300)) return null;
  try {
    const menu = planWeek({ dishes: menuDishes, target: { kcal: Math.round(kcal), protein_g: Math.round(protein) }, conditions, seed });
    return {
      avoided: [...conditions],
      days: menu.days.map((d) => ({
        kcal: d.totals.kcal,
        protein: d.totals.protein_g,
        withinTarget: d.withinTarget,
        meals: d.meals.map((m) => ({
          meal: m.meal,
          items: m.items.map((it) => ({
            id: it.dishId,
            title: byId.get(it.dishId)?.title ?? it.dishId,
            portion: it.portion,
            kcal: it.macros.kcal,
            protein: it.macros.protein_g,
            carbs: it.macros.carbs_g,
            fiber: Math.round((byId.get(it.dishId)?.nutrition.fiber_g ?? 0) * it.portion * 10) / 10,
            leftover: !!it.leftover,
            ...(it.cookServings !== undefined ? { cookServings: it.cookServings } : {}),
          })),
        })),
      })),
    };
  } catch (e) {
    if (e instanceof MenuError || e instanceof RangeError) return null;
    throw e;
  }
}

/** Totals of the meals marked eaten. Whole grams and kcal, as the app shows them. */
export function eatenTotals(day: RealDay | undefined, eaten: readonly string[]): { k: number; p: number; c: number; f: number } {
  const t = { k: 0, p: 0, c: 0, f: 0 };
  if (!day) return t;
  for (const m of day.meals)
    if (eaten.includes(m.meal))
      for (const it of m.items) {
        t.k += it.kcal;
        t.p += it.protein;
        t.c += it.carbs;
        t.f += it.fiber;
      }
  return { k: Math.round(t.k), p: Math.round(t.p), c: Math.round(t.c), f: Math.round(t.f) };
}

/** The dish's main item of a day: dinner's first dish, else lunch's, else the first dish. */
export function headline(day: RealDay): RealItem | undefined {
  const of = (meal: MenuMeal) => day.meals.find((m) => m.meal === meal)?.items[0];
  return of("dinner") ?? of("lunch") ?? day.meals[0]?.items[0];
}

export interface RealRecipe {
  id: string;
  title: string;
  minutes: number;
  /** Per serving, computed by @hara/core. */
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  servings: number;
  lines: { vi: string; en: string; grams: number }[];
  /** AI-drafted steps (Vietnamese); `minutes` sets a timer. */
  steps: { text: string; minutes?: number }[];
  reviewed: boolean;
}

export function realRecipe(id: string, servings = 1): RealRecipe | null {
  const d = byId.get(id);
  if (!d) return null;
  const s = servings > 0 ? servings : 1;
  const n = d.nutrition;
  return {
    id,
    title: d.title,
    minutes: d.cookMinutes,
    kcal: n.kcal,
    protein: n.protein_g,
    carbs: n.carbs_g,
    fat: n.fat_g,
    servings: s,
    reviewed: d.reviewed,
    steps: d.steps.map((s) => ({ ...s })),
    lines: scaleIngredients(d.lines, s).map((l) => {
      const ing = ingredientById(l.ingredientId);
      return { vi: ing?.name_vi ?? l.ingredientId, en: ing?.name_en ?? l.ingredientId, grams: l.grams };
    }),
  };
}

/** English ingredient names of a library dish (the app draws its plate from them), or null. */
export const dishIngredientsEn = (id: string): string[] | null => {
  const d = byId.get(id);
  return d ? d.lines.map((l) => ingredientById(l.ingredientId)?.name_en ?? l.ingredientId) : null;
};

/** Grams to buy for the whole week: every dish cooked, times the servings cooked. Leftovers add nothing. */
export function weekShopping(week: RealWeek): { vi: string; en: string; grams: number }[] {
  const sum = new Map<string, number>();
  for (const day of week.days)
    for (const m of day.meals)
      for (const it of m.items) {
        if (it.leftover) continue;
        const d = byId.get(it.id);
        if (!d) continue;
        for (const l of scaleIngredients(d.lines, it.cookServings ?? it.portion))
          sum.set(l.ingredientId, (sum.get(l.ingredientId) ?? 0) + l.grams);
      }
  return [...sum]
    .map(([id, grams]) => {
      const ing = ingredientById(id);
      return { vi: ing?.name_vi ?? id, en: ing?.name_en ?? id, grams: Math.round(grams) };
    })
    .sort((a, b) => b.grams - a.grams);
}

export interface EatenMeal { meal: string; dishIds: string[]; kcal: number; protein: number; carbs: number; fiber: number }

/** One saved entry per meal marked eaten: its dishes and totals, computed by the same code as the screen. */
export function eatenMeals(day: RealDay | undefined, eaten: readonly string[]): EatenMeal[] {
  if (!day) return [];
  return day.meals
    .filter((m) => eaten.includes(m.meal))
    .map((m) => {
      const t = eatenTotals({ ...day, meals: [m] }, [m.meal]);
      return { meal: m.meal, dishIds: m.items.map((i) => i.id), kcal: t.k, protein: t.p, carbs: t.c, fiber: t.f };
    });
}

/** Meals saved earlier today that still match today's menu dish for dish, so they can show as eaten again. */
export function stillEaten(day: RealDay | undefined, saved: readonly EatenMeal[]): string[] {
  if (!day) return [];
  return saved
    .filter((s) => {
      const m = day.meals.find((x) => x.meal === s.meal);
      return !!m && m.items.map((i) => i.id).join() === s.dishIds.join();
    })
    .map((s) => s.meal);
}
