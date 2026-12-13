import { recipeNutrition, type IngredientLine, type MenuDish, type RecipeNutrition } from "@hara/core";
import { dishRows, type DishKind } from "./dishes";
import { ingredients, type Ingredient } from "./ingredients";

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
  /** Drafted by AI; the owner flips this after checking the dish. */
  reviewed: boolean;
}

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

export const dishes: LibraryDish[] = dishRows.map(([id, title, kind, meals, minutes, spec]) => {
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
