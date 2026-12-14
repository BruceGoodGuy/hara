import { describe, expect, it } from "vitest";
import { testD1 } from "@hara/db/testing";
import { planWeek } from "@hara/core";
import { dishes, ingredients, menuDishes } from "../src/index";
import { librarySeedSql } from "../src/seed";

describe("dish library", () => {
  it("has about 150 dishes with unique ids", () => {
    expect(dishes.length).toBeGreaterThanOrEqual(150);
    expect(new Set(dishes.map((d) => d.id)).size).toBe(dishes.length);
    expect(new Set(ingredients.map((i) => i.id)).size).toBe(ingredients.length);
  });

  it("covers every meal and kind the weekly menu needs", () => {
    for (const meal of ["breakfast", "lunch", "dinner", "snack"] as const) {
      expect(dishes.filter((d) => d.meals.includes(meal)).length, meal).toBeGreaterThanOrEqual(15);
    }
    for (const kind of ["one", "main", "soup", "side", "starch", "snack"] as const) {
      expect(dishes.some((d) => d.kind === kind), kind).toBe(true);
    }
  });

  it("computes plausible per-serving numbers for every dish", () => {
    for (const d of dishes) {
      const n = d.nutrition;
      expect(n.kcal, d.id).toBeGreaterThan(20);
      expect(n.kcal, d.id).toBeLessThan(1100);
      // Energy from macros (4/4/9) should be close to the summed kcal.
      const fromMacros = n.protein_g * 4 + n.carbs_g * 4 + n.fat_g * 9;
      expect(Math.abs(fromMacros - n.kcal) / n.kcal, d.id).toBeLessThan(n.kcal < 100 ? 0.35 : 0.2);
      expect(d.cookMinutes, d.id).toBeGreaterThan(0);
      expect(d.reviewed, d.id).toBe(false);
    }
  });

  it("names a USDA source for every ingredient and tracks which were checked", () => {
    expect(ingredients.every((i) => i.usda.length > 0)).toBe(true);
    expect(ingredients.filter((i) => i.verified).length).toBe(201);
  });

  it("flags known cases", () => {
    const flags = (id: string) => dishes.find((d) => d.id === id)?.nutrition.flags ?? [];
    expect(flags("che_dau_xanh")).toContain("high_free_sugar");
    expect(flags("gan_xao_hanh")).toContain("high_purine");
    expect(flags("bong_cai_luoc")).toEqual([]);
  });
});

describe("librarySeedSql", () => {
  it("loads into the core schema as drafts", () => {
    const db = testD1("core");
    db.raw.exec(librarySeedSql(1_765_000_000_000));
    const count = (sql: string) => (db.raw.prepare(sql).get() as { n: number }).n;
    expect(count("SELECT COUNT(*) AS n FROM recipes")).toBe(dishes.length);
    expect(count("SELECT COUNT(*) AS n FROM ingredients")).toBe(ingredients.length);
    expect(count("SELECT COUNT(*) AS n FROM recipes WHERE status <> 'draft' OR public <> 0")).toBe(0);
    const row = db.raw.prepare("SELECT title, macros_json, meta_json FROM recipes WHERE id = 'lib_pho_bo'").get() as {
      title: string;
      macros_json: string;
      meta_json: string;
    };
    expect(row.title).toBe("Phở bò tái");
    expect(JSON.parse(row.macros_json).kcal).toBe(dishes.find((d) => d.id === "pho_bo")?.nutrition.kcal);
    expect(JSON.parse(row.meta_json).reviewed).toBe(false);
  });

  it("is idempotent", () => {
    const db = testD1("core");
    db.raw.exec(librarySeedSql(1));
    db.raw.exec(librarySeedSql(2));
    expect((db.raw.prepare("SELECT COUNT(*) AS n FROM recipes").get() as { n: number }).n).toBe(dishes.length);
  });
});

describe("weekly menu from the library", () => {
  it("lands most days within target across common targets and all conditions", () => {
    for (const [kcal, protein_g] of [[1500, 100], [2000, 140], [2800, 170]] as const) {
      for (const conditions of [[], ["hypertension", "diabetes", "gout"]] as const) {
        let ok = 0;
        for (let seed = 1; seed <= 5; seed++) {
          ok += planWeek({ dishes: menuDishes, target: { kcal, protein_g }, conditions: [...conditions], seed }).days.filter((d) => d.withinTarget).length;
        }
        expect(ok, `${kcal}/${protein_g}/${conditions.length}`).toBeGreaterThanOrEqual(32); // 90% of 35 days
      }
    }
  });
});

describe("dish steps", () => {
  it("every dish has steps, and timers are whole positive minutes", () => {
    for (const d of dishes) {
      expect(d.steps.length, d.id).toBeGreaterThan(0);
      for (const s of d.steps) {
        expect(s.text.trim().length, d.id).toBeGreaterThan(3);
        expect(s.text, d.id).not.toMatch(/@\d|\|/);
        if (s.minutes !== undefined) expect(Number.isInteger(s.minutes) && s.minutes > 0 && s.minutes <= 120, d.id).toBe(true);
      }
    }
  });

  it("steps carry no links or first-person voice", () => {
    for (const d of dishes) for (const s of d.steps) expect(s.text, d.id).not.toMatch(/https?:|mình|tôi|chuyên gia/i);
  });
});
