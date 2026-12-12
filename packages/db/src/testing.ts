/**
 * Test-only D1 stand-in backed by Node's built-in SQLite, with this repo's migrations
 * applied. Never imported by Worker code.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { D1Like } from "./index";

const root = join(import.meta.dirname, "..", "migrations");

export function testD1(name: "core" | "health" | "audit"): D1Like & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync(join(root, name)).sort()) raw.exec(readFileSync(join(root, name, f), "utf8"));
  return {
    raw,
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const v = values as SQLInputValue[];
          return {
            first: async <T>() => (raw.prepare(sql).get(...v) as T | undefined) ?? null,
            all: async <T>() => ({ results: raw.prepare(sql).all(...v) as T[] }),
            run: async () => raw.prepare(sql).run(...v),
          };
        },
      };
    },
  };
}
