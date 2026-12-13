/**
 * SQL that loads the library into D1 `hara-core` (migration 0003 must be applied).
 * Everything goes in as `draft` and not public: ingredient values are provisional and
 * dishes are unreviewed. Re-running replaces the same rows.
 */
import { dishes, ingredients } from "./index";

const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
const j = (v: unknown) => q(JSON.stringify(v));

export function librarySeedSql(nowMs: number): string {
  if (!Number.isInteger(nowMs) || nowMs <= 0) throw new RangeError("nowMs must be a positive integer");
  const out: string[] = [];
  for (const i of ingredients) {
    const source = `USDA FoodData Central SR Legacy: ${i.usda}${i.verified ? "" : " (provisional, not yet verified)"}`;
    out.push(
      "INSERT OR REPLACE INTO ingredients (id, name_vi, name_en, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, sodium_mg_100g, tags_json, verified, source_ref) VALUES (" +
        [q(i.id), q(i.name_vi), q(i.name_en), i.kcal, i.protein_g, i.carbs_g, i.fat_g, i.fiber_g, i.sodium_mg, j(i.tags), i.verified ? 1 : 0, q(source)].join(", ") +
        ");",
    );
  }
  for (const d of dishes) {
    const { flags, fiber_g, sodium_mg, ...macros } = d.nutrition;
    out.push(
      "INSERT OR REPLACE INTO recipes (id, slug, status, source, owner_id, lang, title, servings, steps_json, ingredients_json, macros_json, meta_json, version, public, created_at, updated_at) VALUES (" +
        [
          q(`lib_${d.id}`),
          q(d.id.replaceAll("_", "-")),
          "'draft'",
          "'ai'",
          "NULL",
          "'vi'",
          q(d.title),
          d.servings,
          j(d.steps),
          j(d.lines.map((l) => ({ ingredient_id: l.ingredientId, grams: l.grams }))),
          j({ ...macros, fiber_g, sodium_mg }),
          j({ kind: d.kind, meals: d.meals, cook_minutes: d.cookMinutes, flags, reviewed: d.reviewed }),
          1,
          0,
          nowMs,
          nowMs,
        ].join(", ") +
        ");",
    );
  }
  return out.join("\n") + "\n";
}
