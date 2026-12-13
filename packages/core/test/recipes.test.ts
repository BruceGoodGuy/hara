import { describe, expect, it } from "vitest";
import { recipeNutrition, type IngredientNutrients } from "../src/recipes";

const db: Record<string, IngredientNutrients> = {
  rice: { kcal: 130, protein_g: 2.7, carbs_g: 28.2, fat_g: 0.3, fiber_g: 0.4, sodium_mg: 1 },
  chicken: { kcal: 120, protein_g: 22.5, carbs_g: 0, fat_g: 2.6, fiber_g: 0, sodium_mg: 45 },
  fish_sauce: { kcal: 35, protein_g: 5.1, carbs_g: 3.6, fat_g: 0, fiber_g: 0, sodium_mg: 7851 },
  sugar: { kcal: 387, protein_g: 0, carbs_g: 100, fat_g: 0, fiber_g: 0, sodium_mg: 1, tags: ["free_sugar"] },
  liver: { kcal: 134, protein_g: 21.4, carbs_g: 2.5, fat_g: 3.7, fiber_g: 0, sodium_mg: 87, tags: ["purine_avoid"] },
};
const lookup = (id: string) => db[id];

describe("recipeNutrition", () => {
  it("sums ingredients by grams and rounds per serving", () => {
    const r = recipeNutrition(
      [{ ingredientId: "rice", grams: 200 }, { ingredientId: "chicken", grams: 100 }],
      1,
      lookup,
    );
    expect(r).toEqual({ kcal: 380, protein_g: 27.9, carbs_g: 56.4, fat_g: 3.2, fiber_g: 0.8, sodium_mg: 47, flags: [] });
  });

  it("divides by servings", () => {
    const one = recipeNutrition([{ ingredientId: "chicken", grams: 100 }], 1, lookup);
    const two = recipeNutrition([{ ingredientId: "chicken", grams: 200 }], 2, lookup);
    expect(two).toEqual(one);
  });

  it("flags sodium above one third of the WHO daily limit", () => {
    const low = recipeNutrition([{ ingredientId: "fish_sauce", grams: 8 }], 1, lookup);
    const high = recipeNutrition([{ ingredientId: "fish_sauce", grams: 9 }], 1, lookup);
    expect(low.flags).not.toContain("high_sodium"); // 628 mg
    expect(high.flags).toContain("high_sodium"); // 707 mg
  });

  it("flags free sugar above 10% of the dish's energy", () => {
    const base = [{ ingredientId: "rice", grams: 200 }];
    expect(recipeNutrition([...base, { ingredientId: "sugar", grams: 5 }], 1, lookup).flags).toEqual([]);
    expect(recipeNutrition([...base, { ingredientId: "sugar", grams: 10 }], 1, lookup).flags).toEqual(["high_free_sugar"]);
  });

  it("flags purine-rich ingredients by presence", () => {
    const r = recipeNutrition([{ ingredientId: "liver", grams: 20 }, { ingredientId: "rice", grams: 200 }], 1, lookup);
    expect(r.flags).toEqual(["high_purine"]);
  });

  it("rejects unknown ingredients, empty recipes and bad amounts", () => {
    expect(() => recipeNutrition([{ ingredientId: "x", grams: 10 }], 1, lookup)).toThrow(/Unknown/);
    expect(() => recipeNutrition([], 1, lookup)).toThrow(RangeError);
    expect(() => recipeNutrition([{ ingredientId: "rice", grams: 0 }], 1, lookup)).toThrow(RangeError);
    expect(() => recipeNutrition([{ ingredientId: "rice", grams: 10 }], 0, lookup)).toThrow(RangeError);
  });
});
