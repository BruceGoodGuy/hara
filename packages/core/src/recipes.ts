/**
 * Recipe nutrition: per-serving macros and nutrient flags computed from ingredient
 * grams and per-100 g ingredient values. Numbers shown to users come from here, never
 * from AI output or hand-typed dish totals.
 */
import type { IngredientLine, Macros } from "./portions";

/** Values per 100 g of the ingredient as used in the recipe (raw unless the name says cooked). */
export interface IngredientNutrients {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sodium_mg: number;
  tags?: readonly IngredientTag[];
}

/**
 * - `free_sugar`: its carbohydrate counts as free sugar (sugar, honey, sweetened condensed milk).
 * - `purine_avoid` / `purine_limit`: organ meats / shellfish and oily small fish, per ACR 2012
 *   gout guideline (Khanna et al., Arthritis Care Res 2012;64(10):1431-46, lifestyle advice).
 */
export type IngredientTag = "free_sugar" | "purine_avoid" | "purine_limit";

export type NutrientFlag = "high_sodium" | "high_free_sugar" | "high_purine";

export interface RecipeNutrition extends Macros {
  fiber_g: number;
  sodium_mg: number;
  flags: NutrientFlag[];
}

/** WHO 2012 sodium guideline: under 2,000 mg/day for adults; a meal gets one third. */
export const SODIUM_PER_MEAL_MG = 2000 / 3;
/** WHO 2015 sugars guideline: free sugars under 10% of energy intake. */
export const FREE_SUGAR_ENERGY_SHARE = 0.1;

/**
 * Link from flags to the health-condition tags they matter for.
 * Approved by the owner on 2026-12-13 (see work/0015-dish-library/plan.md).
 */
export const CONDITION_FLAGS = {
  hypertension: "high_sodium",
  diabetes: "high_free_sugar",
  gout: "high_purine",
} as const satisfies Record<string, NutrientFlag>;

const round1 = (n: number) => Math.round(n * 10) / 10;

export function recipeNutrition(
  lines: readonly IngredientLine[],
  servings: number,
  lookup: (id: string) => IngredientNutrients | undefined,
): RecipeNutrition {
  if (!(servings > 0)) throw new RangeError("Servings must be positive");
  if (lines.length === 0) throw new RangeError("A recipe needs ingredients");
  let kcal = 0, p = 0, c = 0, f = 0, fiber = 0, na = 0, sugarKcal = 0;
  let purine = false;
  for (const l of lines) {
    if (!(l.grams > 0)) throw new RangeError(`Grams must be positive: ${l.ingredientId}`);
    const n = lookup(l.ingredientId);
    if (!n) throw new RangeError(`Unknown ingredient: ${l.ingredientId}`);
    const k = l.grams / 100;
    kcal += n.kcal * k;
    p += n.protein_g * k;
    c += n.carbs_g * k;
    f += n.fat_g * k;
    fiber += n.fiber_g * k;
    na += n.sodium_mg * k;
    if (n.tags?.includes("free_sugar")) sugarKcal += n.carbs_g * k * 4;
    if (n.tags?.includes("purine_avoid") || n.tags?.includes("purine_limit")) purine = true;
  }
  const s = servings;
  const flags: NutrientFlag[] = [];
  if (na / s > SODIUM_PER_MEAL_MG) flags.push("high_sodium");
  if (kcal > 0 && sugarKcal / kcal > FREE_SUGAR_ENERGY_SHARE) flags.push("high_free_sugar");
  if (purine) flags.push("high_purine");
  return {
    kcal: Math.round(kcal / s),
    protein_g: round1(p / s),
    carbs_g: round1(c / s),
    fat_g: round1(f / s),
    fiber_g: round1(fiber / s),
    sodium_mg: Math.round(na / s),
    flags,
  };
}
