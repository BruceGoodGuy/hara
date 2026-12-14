// Real data for the /app screens: the week from the @hara/core planner and the dish library.
// Everything runs in the browser. Nothing is stored or sent, so health conditions never leave the device.
import { MenuError, dayGap, gapMatters, planTotals, planWeek, rebalance, recipeNutrition, scaleIngredients, type Condition, type MenuMeal, type PlanMeal, type RebalanceMode } from "@hara/core";
import { dishes, ingredientById, menuDishes, type LibraryDish } from "@hara/library";

/** How many dishes the library holds, for copy like "search 267 dishes". */
export const LIB_N = dishes.length;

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
export function weekShopping(week: RealWeek): { vi: string; en: string; grams: number; group: ShopGroup }[] {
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
      return { vi: ing?.name_vi ?? id, en: ing?.name_en ?? id, grams: Math.round(grams), group: shopGroup(ing?.usda ?? "") };
    })
    .sort((a, b) => b.grams - a.grams);
}

/**
 * Something actually eaten in place of the plan: a library dish (id set, numbers from the library
 * times the portion) or the person's own entry (name and numbers they typed, portion 1).
 */
export interface LogItem { id?: string; name: string; portion: number; kcal: number; protein: number; carbs: number; fiber: number }
/** Meal key to what was actually eaten. A meal with an entry here counts as eaten. */
export type Swaps = Record<string, LogItem[]>;

export interface EatenMeal { meal: string; dishIds: string[]; kcal: number; protein: number; carbs: number; fiber: number; items?: LogItem[] }

const r1 = (x: number) => Math.round(x * 10) / 10;

/** A library dish at a portion, with its numbers from the library's nutrition. */
export function libraryItem(id: string, portion = 1): LogItem | null {
  const d = byId.get(id);
  if (!d || !(portion >= 0.25 && portion <= 10)) return null;
  const n = d.nutrition;
  return { id, name: d.title, portion, kcal: Math.round(n.kcal * portion), protein: r1(n.protein_g * portion), carbs: r1(n.carbs_g * portion), fiber: r1(n.fiber_g * portion) };
}

/** How much of one ingredient was in what they ate, relative to the recipe: 0 none, 0.5 less, 1 as written, 1.5 more. */
export type Levels = Record<string, number>;
/** Extras people often add that aren't in the recipe: grams per "one more" step. */
export const EXTRAS: { id: string; grams: number; vi: string; en: string }[] = [
  { id: "oil", grams: 10, vi: "nước béo", en: "fatty broth" },
  { id: "egg", grams: 50, vi: "trứng", en: "egg" },
];

/** The ingredients of a library dish for one serving, for the "adjust" view. */
export function dishParts(id: string): { id: string; vi: string; en: string; grams: number }[] {
  const d = byId.get(id);
  if (!d) return [];
  return d.lines.map((l) => {
    const i = ingredientById(l.ingredientId)!;
    return { id: l.ingredientId, vi: i.name_vi, en: i.name_en, grams: l.grams };
  });
}

/**
 * A library dish at a portion with some ingredients changed (more noodles, less meat, extra
 * fatty broth). Numbers are recomputed in packages/core from the ingredient table. Extras are
 * keyed "+id" with a count. The name notes what changed, so the log still reads right later.
 */
export function adjustedItem(id: string, portion: number, levels: Levels, lang: "vi" | "en" = "vi"): LogItem | null {
  const d = byId.get(id);
  if (!d || !(portion >= 0.25 && portion <= 10)) return null;
  const lines = d.lines
    .map((l) => ({ ingredientId: l.ingredientId, grams: l.grams * portion * (levels[l.ingredientId] ?? 1) }))
    .filter((l) => l.grams > 0);
  const notes: string[] = [];
  for (const x of EXTRAS) {
    const n = levels[`+${x.id}`] ?? 0;
    if (n > 0) {
      const have = lines.find((l) => l.ingredientId === x.id);
      if (have) have.grams += x.grams * n;
      else lines.push({ ingredientId: x.id, grams: x.grams * n });
      notes.push((lang === "en" ? "extra " : "thêm ") + (lang === "en" ? x.en : x.vi));
    }
  }
  if (!lines.length) return null;
  for (const l of d.lines) {
    const v = levels[l.ingredientId];
    if (v === undefined || v === 1) continue;
    const i = ingredientById(l.ingredientId)!;
    const nm = (lang === "en" ? i.name_en : i.name_vi).replace(/\s*\(.*?\)/g, "").replace(/, /g, "/").toLowerCase();
    notes.unshift(v === 0 ? (lang === "en" ? `no ${nm}` : `không ${nm}`) : v < 1 ? (lang === "en" ? `less ${nm}` : `ít ${nm}`) : (lang === "en" ? `more ${nm}` : `nhiều ${nm}`));
  }
  const n = recipeNutrition(lines, 1, ingredientById);
  const name = notes.length ? `${d.title} (${notes.join(", ")})` : d.title;
  return { id, name: name.length > 60 ? name.slice(0, 59) + "…" : name, portion, kcal: n.kcal, protein: n.protein_g, carbs: n.carbs_g, fiber: n.fiber_g };
}

/** Lower case without Vietnamese marks, so "pho" finds "Phở". */
export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase().trim();

/** Library dishes whose name holds every word typed, best match (name starts with it) first. */
export function searchDishes(q: string, limit = 40, kind = ""): { id: string; name: string; kcal: number; protein: number }[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return dishes
    .filter((d) => !kind || d.kind === kind)
    .map((d) => ({ d, t: fold(d.title) }))
    .filter(({ t }) => words.every((w) => t.includes(w)))
    .sort((a, b) => (words.length && b.t.startsWith(words[0]!) ? 1 : 0) - (words.length && a.t.startsWith(words[0]!) ? 1 : 0) || a.t.localeCompare(b.t))
    .slice(0, limit)
    .map(({ d }) => ({ id: d.id, name: d.title, kcal: Math.round(d.nutrition.kcal), protein: Math.round(d.nutrition.protein_g) }));
}

export function sumItems(items: readonly LogItem[]): { k: number; p: number; c: number; f: number } {
  const t = { k: 0, p: 0, c: 0, f: 0 };
  for (const it of items) { t.k += it.kcal; t.p += it.protein; t.c += it.carbs; t.f += it.fiber; }
  return { k: Math.round(t.k), p: Math.round(t.p), c: Math.round(t.c), f: Math.round(t.f) };
}

/** Totals of the day: planned dishes for meals marked eaten, what was actually eaten for swapped meals. */
export function dayTotals(day: RealDay | undefined, eaten: readonly string[], swaps: Swaps = {}): { k: number; p: number; c: number; f: number } {
  const t = eatenTotals(day, eaten.filter((m) => !swaps[m]));
  for (const items of Object.values(swaps)) {
    const s = sumItems(items);
    t.k += s.k; t.p += s.p; t.c += s.c; t.f += s.f;
  }
  return t;
}

/** One saved entry per meal eaten: its dishes and totals, computed by the same code as the screen. */
export function eatenMeals(day: RealDay | undefined, eaten: readonly string[], swaps: Swaps = {}): EatenMeal[] {
  const out: EatenMeal[] = [];
  for (const m of day?.meals ?? []) {
    if (!eaten.includes(m.meal) || swaps[m.meal]) continue;
    const t = eatenTotals({ ...day!, meals: [m] }, [m.meal]);
    out.push({ meal: m.meal, dishIds: m.items.map((i) => i.id), kcal: t.k, protein: t.p, carbs: t.c, fiber: t.f });
  }
  for (const [meal, items] of Object.entries(swaps)) {
    if (!items.length) continue;
    const t = sumItems(items);
    out.push({ meal, dishIds: items.flatMap((i) => (i.id ? [i.id] : [])), kcal: t.k, protein: t.p, carbs: t.c, fiber: t.f, items: items.map(({ id, name, portion, kcal, protein, carbs, fiber }) => ({ ...(id ? { id } : {}), name, portion, kcal, protein, carbs, fiber })) });
  }
  return out;
}

/** What today's saved entries mean on screen: meals eaten as planned, and meals with what was eaten instead. */
export function restoreEaten(day: RealDay | undefined, saved: readonly EatenMeal[]): { ate: string[]; swaps: Swaps } {
  const swaps: Swaps = {};
  for (const s of saved) if (s.items?.length) swaps[s.meal] = s.items.map((i) => ({ ...i }));
  return { ate: [...stillEaten(day, saved.filter((s) => !s.items?.length)), ...Object.keys(swaps)], swaps };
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

/** Today's dishes changed by a rebalance, per meal not yet eaten: [dishId, portion] pairs. */
export type PlanOverride = Record<string, [string, number][]>;

function realItem(id: string, portion: number): RealItem | null {
  const it = libraryItem(id, portion);
  return it ? { id, title: it.name, portion, kcal: it.kcal, protein: it.protein, carbs: it.carbs, fiber: it.fiber, leftover: false } : null;
}

/** The day with a rebalance applied to its meals; the day itself when there is none. */
export function withOverride(day: RealDay | undefined, ov: PlanOverride | undefined): RealDay | undefined {
  if (!day || !ov || !Object.keys(ov).length) return day;
  const meals = day.meals.map((m) => {
    const o = ov[m.meal];
    if (!o) return m;
    const items = o.map(([id, p]) => realItem(id, p)).filter((x): x is RealItem => !!x);
    return items.length ? { meal: m.meal, items } : m;
  });
  const t = meals.flatMap((m) => m.items).reduce((a, i) => ({ k: a.k + i.kcal, p: a.p + i.protein }), { k: 0, p: 0 });
  return { ...day, meals, kcal: Math.round(t.k), protein: r1(t.p) };
}

export interface DayCheck {
  /** Positive kcal is over the target, negative protein is short, counting the rest of today as planned. */
  gap: { kcal: number; protein: number };
  matters: boolean;
  /** Meals still to eat today. */
  left: MenuMeal[];
}

const planOf = (day: RealDay, meals: readonly string[]): PlanMeal[] =>
  day.meals.filter((m) => meals.includes(m.meal)).map((m) => ({ meal: m.meal, items: m.items.map((i) => ({ dishId: i.id, portion: i.portion })) }));
const menuById = new Map(menuDishes.map((d) => [d.id, d]));

/** How today stands against the target once the meals still to eat are eaten as planned. */
export function checkDay(day: RealDay | undefined, eaten: readonly string[], swaps: Swaps, target: { kcal: number; protein: number }): DayCheck | null {
  if (!day || !(target.kcal > 0)) return null;
  const ate = dayTotals(day, eaten, swaps);
  const left = day.meals.map((m) => m.meal).filter((m) => !eaten.includes(m) && !swaps[m]);
  const rest = planTotals(planOf(day, left), menuById);
  const g = dayGap({ kcal: ate.k, protein_g: ate.p }, rest, { kcal: target.kcal, protein_g: target.protein });
  return { gap: { kcal: g.kcal, protein: g.protein_g }, matters: gapMatters(g, { kcal: target.kcal, protein_g: target.protein }), left };
}

export interface RebalancePreview {
  override: PlanOverride;
  /** Old and new dishes of each meal that changes. */
  changes: { meal: MenuMeal; before: RealItem[]; after: RealItem[] }[];
  /** The day's gap after the change. */
  gap: { kcal: number; protein: number };
}

/** A suggestion for the meals still to eat today, or null when none is left or nothing would change. */
export function previewRebalance(
  day: RealDay | undefined, eaten: readonly string[], swaps: Swaps, target: { kcal: number; protein: number }, mode: RebalanceMode, conditions: Condition[] = [],
): RebalancePreview | null {
  const c = checkDay(day, eaten, swaps, target);
  if (!c || !day || !c.left.length) return null;
  const ate = dayTotals(day, eaten, swaps);
  const out = rebalance(planOf(day, c.left), { kcal: target.kcal - ate.k, protein_g: target.protein - ate.p }, mode, menuDishes, conditions);
  if (!out) return null;
  const override: PlanOverride = {};
  const changes: RebalancePreview["changes"] = [];
  for (const m of out) {
    const before = day.meals.find((x) => x.meal === m.meal)?.items ?? [];
    const same = before.length === m.items.length && before.every((b, i) => b.id === m.items[i]!.dishId && b.portion === m.items[i]!.portion);
    if (same) continue;
    override[m.meal] = m.items.map((i) => [i.dishId, i.portion]);
    changes.push({ meal: m.meal, before, after: m.items.map((i) => realItem(i.dishId, i.portion)).filter((x): x is RealItem => !!x) });
  }
  if (!changes.length) return null;
  const after = checkDay(withOverride(day, override), eaten, swaps, target)!;
  return { override, changes, gap: after.gap };
}

/** Dishes of one kind (or all) that suit a meal first, then the rest, by name. For browsing without a search. */
export function browseDishes(meal: string, kind = "", limit = 60): { id: string; name: string; kcal: number; protein: number }[] {
  const m = meal as MenuMeal;
  return dishes
    .filter((d) => !kind || d.kind === kind)
    .map((d) => ({ d, fit: d.meals.includes(m as never) ? 0 : 1, t: fold(d.title) }))
    .sort((a, b) => a.fit - b.fit || a.t.localeCompare(b.t))
    .slice(0, limit)
    .map(({ d }) => ({ id: d.id, name: d.title, kcal: Math.round(d.nutrition.kcal), protein: Math.round(d.nutrition.protein_g) }));
}

/** Shelf group for the shopping list, from the ingredient's USDA description (the food it is keyed to). */
export type ShopGroup = "veg" | "protein" | "starch" | "season" | "other";
const GROUP_WORDS: [ShopGroup, RegExp][] = [
  ["veg", /^(Mung beans, mature seeds, sprouted|Beans, snap|Soybeans, green)/i],
  ["season", /^(Sauce|Soy sauce|Oil|Vinegar|Sugars,|Salt|Spices|Salad dressing|Fish sauce|Seasoning|Tamarinds|Honey|Syrups|Pepper, black|Leavening|Gelatin|Soup, (?!ramen))/i],
  ["protein", /^(Fish|Pork|Mollusks|Chicken|Beef|Egg,|Tofu|Game meat|Crustaceans|Squab|Duck|Turkey|Lamb|Veal|Sausage|Frankfurter|Luncheon|Bologna|Ham|Pate|Frog legs)/i],
  ["starch", /^(Rice|Noodles|Bread|Wheat flour|Wonton|Tapioca|Taro|Yam,|Sweet potato,|Potato|Corn|Oats|Cereals|Pasta|Spaghetti|Macaroni|Rolls|Crackers|Cassava|Bagels|Tortillas|Flour|Couscous|Quinoa|Buckwheat|Barley|Millet|Arrowroot|Soup, ramen)/i],
  ["other", /^(Milk|Yogurt|Cheese|Cream|Butter|Nuts|Seeds|Beverages|Soymilk|Beans|Mung beans|Soybeans|Peanut|Chickpeas|Lentils|Peas, split|Cowpeas|Ice creams)/i],
];
export const shopGroup = (usda: string): ShopGroup => GROUP_WORDS.find(([, re]) => re.test(usda))?.[0] ?? "veg";
