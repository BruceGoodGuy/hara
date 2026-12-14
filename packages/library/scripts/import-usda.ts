/**
 * Check the provisional ingredient values against the official USDA FoodData Central
 * SR Legacy CSV download (public domain, CC0).
 *
 *   node scripts/import-usda.ts <folder with food.csv and food_nutrient.csv>
 *
 * Prints one line per ingredient: the official values and any field that differs by
 * more than 2%. Update src/ingredients.ts from the output, then mark checked rows verified.
 * For ingredients in SEARCH it also prints every SR entry that contains all the keywords,
 * with its values, so the right entry can be picked from one run.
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

// Ingredients whose SR description is not confirmed yet: keywords (case-insensitive substrings).
const SEARCH: Record<string, string[]> = {
  // "a|b" means either keyword.
  instant_noodle: ["ramen"],
  cola: ["cola"],
  ice_cream: ["ice cream", "vanilla"],
  pate: ["pate"],
  mayonnaise: ["mayonnaise"],
  coffee: ["coffee, brewed"],
  tea: ["tea, black, brewed"],
  butter: ["butter, salted"],
  wheat_flour: ["wheat flour, white, all-purpose"],
  durian: ["durian"],
  seaweed: ["wakame"],
  loofah: ["dishcloth|towelgourd"],
  bottle_gourd: ["calabash"],
  jicama: ["jicama"],
  snail: ["snail"],
  frog: ["frog"],
  goat: ["goat"],
  eel: ["eel"],
  chicken_wing: ["chicken", "wing", "raw"],
  coconut_meat: ["coconut meat"],
  lychee: ["litchi"],
  longan: ["longan"],
  guava: ["guava"],
};

const dir = process.argv[2];
if (!dir) throw new Error("Usage: node scripts/import-usda.ts <sr-legacy-csv-folder>");

const wanted = new Map(ingredients.map((i) => [i.usda.toLowerCase(), i]));
const fdcToId = new Map<string, string>();
const matchedAs = new Map<string, string>();
const allDescriptions: string[] = [];
for (const [fdcId, , description] of rows(join(dir, "food.csv"))) {
  if (!fdcId || !description) continue;
  allDescriptions.push(description);
  const hit = wanted.get(description.toLowerCase());
  if (hit) { fdcToId.set(fdcId, hit.id); matchedAs.set(hit.id, description); }
}
// No exact match: accept a single SR entry that starts with our description
// (SR adds suffixes such as "(Includes foods for USDA's Food Distribution Program)").
const descToFdc = new Map<string, string>();
for (const [fdcId, , description] of rows(join(dir, "food.csv"))) if (fdcId && description) descToFdc.set(description, fdcId);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9%]+/).filter((w) => w.length > 2);
const suggestions = new Map<string, string[]>();
for (const i of ingredients) {
  if (matchedAs.has(i.id)) continue;
  const starts = allDescriptions.filter((d) => d.toLowerCase().startsWith(i.usda.toLowerCase()));
  const only = starts.length === 1 ? starts[0] : undefined;
  if (only) {
    fdcToId.set(descToFdc.get(only) ?? "", i.id);
    matchedAs.set(i.id, only);
    continue;
  }
  const key = words(i.usda.split(",").slice(0, 2).join(" "));
  suggestions.set(i.id, allDescriptions.filter((d) => key.every((w) => d.toLowerCase().includes(w))).slice(0, 6));
}

const searchHits = new Map<string, string[]>();
const searchFdc = new Set<string>();
for (const [id, keys] of Object.entries(SEARCH)) {
  const hits = allDescriptions.filter((d) => keys.every((k) => k.split("|").some((alt) => d.toLowerCase().includes(alt))));
  searchHits.set(id, hits);
  for (const d of hits) searchFdc.add(descToFdc.get(d) ?? "");
}
for (const list of suggestions.values()) for (const d of list) searchFdc.add(descToFdc.get(d) ?? "");
const searchValues = new Map<string, Partial<Record<Field, number>>>();

const byNutrient = new Map<string, Field>(Object.entries(NUTRIENTS).map(([field, nid]) => [nid, field as Field]));
const official = new Map<string, Partial<Record<Field, number>>>();
for (const [, fdcId, nutrientId, amount] of rows(join(dir, "food_nutrient.csv"))) {
  const field = nutrientId && byNutrient.get(nutrientId);
  if (!fdcId || !field) continue;
  if (searchFdc.has(fdcId)) searchValues.set(fdcId, { ...searchValues.get(fdcId), [field]: Number(amount) });
  const id = fdcToId.get(fdcId);
  if (!id) continue;
  official.set(id, { ...official.get(id), [field]: Number(amount) });
}

for (const i of ingredients) {
  const o = official.get(i.id);
  if (!o) {
    console.log(`${i.id}: NOT FOUND "${i.usda}"`);
    for (const d of suggestions.get(i.id) ?? []) console.log(`    candidate: ${d}: ${JSON.stringify(searchValues.get(descToFdc.get(d) ?? ""))}`);
    continue;
  }
  const as = matchedAs.get(i.id);
  if (as && as !== i.usda) console.log(`${i.id}: matched "${as}"`);
  const diffs = (Object.keys(NUTRIENTS) as Field[])
    .filter((f) => o[f] !== undefined && Math.abs((o[f] ?? 0) - i[f]) > Math.max(0.1, Math.abs(o[f] ?? 0) * 0.02))
    .map((f) => `${f} ${i[f]} -> ${o[f]}`);
  console.log(`${i.id}: ${JSON.stringify(o)}${diffs.length ? "  DIFF " + diffs.join(", ") : "  ok"}`);
}

for (const [id, hits] of searchHits) {
  console.log(`\nSEARCH ${id} [${SEARCH[id]?.join(" + ")}]: ${hits.length} entries`);
  for (const d of hits) console.log(`    ${d}: ${JSON.stringify(searchValues.get(descToFdc.get(d) ?? ""))}`);
}
