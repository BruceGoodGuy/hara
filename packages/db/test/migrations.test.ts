import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "migrations");

function migrate(name: "core" | "health" | "audit"): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON"); // D1 enforces foreign keys by default
  for (const f of readdirSync(join(root, name)).sort()) db.exec(readFileSync(join(root, name, f), "utf8"));
  return db;
}

const now = 1_765_000_000_000;

describe("core migrations", () => {
  it("cascades a user delete to every user-owned table", () => {
    const db = migrate("core");
    db.exec(`
      INSERT INTO users (id, email_hash, email_enc, created_at) VALUES ('u_00000001', 'h', 'f1.a.b', ${now});
      INSERT INTO profiles (user_id, updated_at) VALUES ('u_00000001', ${now});
      INSERT INTO plans (id, user_id, week_start, targets_json, created_by, created_at)
        VALUES ('p1', 'u_00000001', '2026-12-14', '{}', 'code', ${now});
      INSERT INTO logs (id, user_id, ts, kcal, protein_g, carbs_g, fat_g) VALUES ('l1', 'u_00000001', ${now}, 500, 30, 50, 15);
      INSERT INTO subscriptions (user_id, status, trial_end, updated_at) VALUES ('u_00000001', 'trial', ${now}, ${now});
      DELETE FROM users WHERE id = 'u_00000001';`);
    for (const t of ["profiles", "plans", "logs", "subscriptions"]) {
      expect(db.prepare(`SELECT count(*) AS n FROM ${t}`).get()).toEqual({ n: 0 });
    }
  });

  it("rejects invalid enum values and invalid JSON", () => {
    const db = migrate("core");
    db.exec(`INSERT INTO users (id, email_hash, email_enc, created_at) VALUES ('u_00000001', 'h', 'e', ${now})`);
    expect(() => db.exec(`INSERT INTO profiles (user_id, goal, updated_at) VALUES ('u_00000001', 'bulk', ${now})`)).toThrow();
    expect(() => db.exec(`INSERT INTO profiles (user_id, taste_json, updated_at) VALUES ('u_00000001', '{x', ${now})`)).toThrow();
  });

  it("allows public recipes only when published and shared", () => {
    const db = migrate("core");
    const ins = (status: string) =>
      db.exec(`INSERT INTO recipes (id, slug, status, source, title, steps_json, ingredients_json, macros_json, public, created_at, updated_at)
        VALUES ('${status}', '${status}', '${status}', 'editor', 't', '[]', '[]', '{}', 1, ${now}, ${now})`);
    expect(() => ins("draft")).toThrow();
    expect(() => ins("published")).not.toThrow();
  });
});

describe("health migrations", () => {
  it("stores only ciphertext in value columns", () => {
    const db = migrate("health");
    expect(() => db.exec(`INSERT INTO weigh_ins (id, user_id, day, value_enc) VALUES ('w1', 'u', '2026-12-12', '72.4')`)).toThrow();
    expect(() => db.exec(`INSERT INTO weigh_ins (id, user_id, day, value_enc) VALUES ('w1', 'u', '2026-12-12', 'f1.a.b')`)).not.toThrow();
  });

  it("names every non-key, non-metadata column *_enc", () => {
    const db = migrate("health");
    const allowed = new Set(["id", "user_id", "day", "created_at", "updated_at", "provider", "scopes", "expires_at", "wrapped_dek", "kek_version"]);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
    for (const { name } of tables) {
      for (const col of db.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]) {
        expect(allowed.has(col.name) || col.name.endsWith("_enc"), `${name}.${col.name}`).toBe(true);
      }
    }
  });
});

describe("audit migrations", () => {
  it("is append-only", () => {
    const db = migrate("audit");
    db.exec(`INSERT INTO audit_events (id, ts, actor_type, action) VALUES ('a1', ${now}, 'system', 'test')`);
    expect(() => db.exec("UPDATE audit_events SET action = 'x'")).toThrow(/append-only/);
    expect(() => db.exec("DELETE FROM audit_events")).toThrow(/append-only/);
  });
});
