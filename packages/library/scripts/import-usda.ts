/**
 * Check the provisional ingredient values against the official USDA FoodData Central
 * SR Legacy CSV download (public domain, CC0).
 *
 *   node scripts/import-usda.ts <folder with food.csv and food_nutrient.csv>
 *
 * Prints one line per ingredient: the official values and any field that differs by
 * more than 2%. Update src/ingredients.ts from the output, then mark checked rows verified.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ingredients } from "../src/ingredients.ts";

const NUTRIENTS = { kcal: "1008", protein_g: "1003", fat_g: "1004", carbs_g: "1005", fiber_g: "1079", sodium_mg: "1093" } as const;
type Field = keyof typeof NUTRIENTS;

function* rows(path: string): Generator<string[]> {
  const text = readFileSync(path, "utf8");
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); yield row; row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); yield row; }
}

const dir = process.argv[2];
if (!dir) throw new Error("Usage: node scripts/import-usda.ts <sr-legacy-csv-folder>");

const wanted = new Map(ingredients.map((i) => [i.usda.toLowerCase(), i]));
const fdcToId = new Map<string, string>();
for (const [fdcId, , description] of rows(join(dir, "food.csv"))) {
  const hit = description && wanted.get(description.toLowerCase());
  if (fdcId && hit) fdcToId.set(fdcId, hit.id);
}

const byNutrient = new Map<string, Field>(Object.entries(NUTRIENTS).map(([field, nid]) => [nid, field as Field]));
const official = new Map<string, Partial<Record<Field, number>>>();
for (const [, fdcId, nutrientId, amount] of rows(join(dir, "food_nutrient.csv"))) {
  const id = fdcId && fdcToId.get(fdcId);
  const field = nutrientId && byNutrient.get(nutrientId);
  if (!id || !field) continue;
  official.set(id, { ...official.get(id), [field]: Number(amount) });
}

for (const i of ingredients) {
  const o = official.get(i.id);
  if (!o) { console.log(`${i.id}: NOT FOUND "${i.usda}"`); continue; }
  const diffs = (Object.keys(NUTRIENTS) as Field[])
    .filter((f) => o[f] !== undefined && Math.abs((o[f] ?? 0) - i[f]) > Math.max(0.1, Math.abs(o[f] ?? 0) * 0.02))
    .map((f) => `${f} ${i[f]} -> ${o[f]}`);
  console.log(`${i.id}: ${JSON.stringify(o)}${diffs.length ? "  DIFF " + diffs.join(", ") : "  ok"}`);
}
