import { recipeNutrition, type IngredientLine, type MenuDish, type RecipeNutrition } from "@hara/core";
import { dishRows, type DishKind } from "./dishes";
import { ingredients, type Ingredient } from "./ingredients";
import { stepRows } from "./steps";
import { moreRows } from "./more";
import { more2Rows } from "./more2";

const extraRows = [...moreRows, ...more2Rows];
const allDishRows = [...dishRows, ...extraRows.map(([a, b, c, d, e, f]) => [a, b, c, d, e, f] as const)];
const allStepRows: (readonly [string, string])[] = [...stepRows, ...extraRows.map((r) => [r[0], r[6]] as const)];

export { ingredients, type Ingredient } from "./ingredients";
export type { DishKind } from "./dishes";

export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
const MEALS: Record<string, Meal> = { b: "breakfast", l: "lunch", d: "dinner", s: "snack" };

export interface LibraryDish {
  id: string;
  title: string;
  kind: DishKind;
  meals: Meal[];
  cookMinutes: number;
  servings: 1;
  lines: IngredientLine[];
  nutrition: RecipeNutrition;
  /** Cooking steps, drafted by AI like the dish; `minutes` sets a timer for that step. */
  steps: DishStep[];
  /** Drafted by AI; the owner flips this after checking the dish. */
  reviewed: boolean;
}

export interface DishStep {
  text: string;
  minutes?: number;
}

const stepsById = new Map<string, DishStep[]>(
  allStepRows.map(([id, spec]) => [
    id,
    spec.split(" | ").map((raw) => {
      const m = raw.match(/^(.*?)\s*@(\d+)$/);
      return m ? { text: m[1]!, minutes: Number(m[2]) } : { text: raw };
    }),
  ]),
);

const byId = new Map<string, Ingredient>(ingredients.map((i) => [i.id, i]));
export const ingredientById = (id: string): Ingredient | undefined => byId.get(id);

function parseLines(id: string, spec: string): IngredientLine[] {
  return spec.split(" ").map((part) => {
    const [ingredientId, grams] = part.split(":");
    const g = Number(grams);
    if (!ingredientId || !Number.isFinite(g)) throw new Error(`Bad line "${part}" in ${id}`);
    return { ingredientId, grams: g };
  });
}

export const dishes: LibraryDish[] = allDishRows.map(([id, title, kind, meals, minutes, spec]) => {
  const lines = parseLines(id, spec);
  return {
    id,
    title,
    kind,
    meals: [...meals].map((m) => {
      const meal = MEALS[m];
      if (!meal) throw new Error(`Bad meal "${m}" in ${id}`);
      return meal;
    }),
    cookMinutes: minutes,
    servings: 1,
    lines,
    nutrition: recipeNutrition(lines, 1, ingredientById),
    steps: stepsById.get(id) ?? [],
    reviewed: false,
  };
});


/** Library dishes in the shape the weekly menu planner (`@hara/core` planWeek) takes. */
export const menuDishes: MenuDish[] = dishes.map((d) => ({
  id: d.id,
  kind: d.kind,
  meals: d.meals,
  perServing: d.nutrition,
  flags: d.nutrition.flags,
}));
