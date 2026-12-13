import { MenuError, planWeek, scaleIngredients, type Condition, type WeekMenu } from "@hara/core";
import { dishes, ingredientById, menuDishes, type LibraryDish } from "@hara/library";

const CONDITIONS: readonly Condition[] = ["hypertension", "diabetes", "gout"];
const byId = new Map<string, LibraryDish>(dishes.map((d) => [d.id, d]));

export type MenuOutcome =
  | { ok: true; menu: WeekMenu; target: { kcal: number; protein_g: number } }
  | { ok: false; error: "invalid_input" | "not_enough_dishes" };

export interface MenuRequest {
  kcal: number;
  protein: number;
  conditions: Condition[];
  cookOnce: boolean;
}

/** Reads the menu form. Health conditions stay in this object: nothing is stored or sent. */
export function readMenuForm(form: FormData): MenuRequest {
  const num = (k: string) => Number(String(form.get(k) ?? "").replace(",", "."));
  return {
    kcal: num("kcal"),
    protein: num("protein"),
    conditions: CONDITIONS.filter((c) => form.getAll("condition").includes(c)),
    cookOnce: form.get("cookOnce") === "on",
  };
}

/** Builds the week with the shared @hara/core planner. Never throws for bad input. */
export function buildMenu(req: MenuRequest, seed: number): MenuOutcome {
  const { kcal, protein } = req;
  if (!(kcal >= 1200 && kcal <= 5000) || !(protein >= 40 && protein <= 300)) return { ok: false, error: "invalid_input" };
  const target = { kcal: Math.round(kcal), protein_g: Math.round(protein) };
  try {
    return { ok: true, target, menu: planWeek({ dishes: menuDishes, target, conditions: req.conditions, cookOnce: req.cookOnce, seed }) };
  } catch (e) {
    if (e instanceof MenuError) return { ok: false, error: e.code };
    throw e;
  }
}

export const dishTitle = (id: string): string => byId.get(id)?.title ?? id;

/** Ingredient grams to cook for `servings`, with Vietnamese names. */
export function shoppingLines(id: string, servings: number): { name: string; grams: number }[] {
  const d = byId.get(id);
  if (!d) return [];
  return scaleIngredients(d.lines, servings).map((l) => ({ name: ingredientById(l.ingredientId)?.name_vi ?? l.ingredientId, grams: l.grams }));
}

/** Reads ?kcal=&protein= that the calculator links with. Ignores anything out of range. */
export function targetsFromQuery(search: string): { kcal?: number; protein?: number } {
  const q = new URLSearchParams(search);
  const n = (k: string, lo: number, hi: number) => {
    const v = Number(q.get(k));
    return Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : undefined;
  };
  const out: { kcal?: number; protein?: number } = {};
  const k = n("kcal", 1200, 5000);
  const p = n("protein", 40, 300);
  if (k !== undefined) out.kcal = k;
  if (p !== undefined) out.protein = p;
  return out;
}
