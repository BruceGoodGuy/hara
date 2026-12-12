import { describe, expect, it } from "vitest";
import { forUser, ScopeError, type D1Like } from "../src/index";

function fakeDb() {
  const calls: { sql: string; values: unknown[] }[] = [];
  const db: D1Like = {
    prepare: (sql) => ({
      bind: (...values) => {
        calls.push({ sql, values });
        return { first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) };
      },
    }),
  };
  return { db, calls };
}

describe("forUser", () => {
  it("binds the session user id as ?1", async () => {
    const { db, calls } = fakeDb();
    await forUser(db, "user_0001").all("SELECT * FROM logs WHERE user_id = ?1 AND ts > ?2", 5);
    expect(calls[0]?.values).toEqual(["user_0001", 5]);
  });

  it("refuses SQL without the user filter", async () => {
    const { db } = fakeDb();
    const scoped = forUser(db, "user_0001");
    await expect(scoped.all("SELECT * FROM logs")).rejects.toThrow(ScopeError);
    await expect(scoped.run("DELETE FROM logs WHERE user_id = ?2", "x")).rejects.toThrow(ScopeError);
  });

  it("refuses malformed user ids", () => {
    expect(() => forUser(fakeDb().db, "")).toThrow(ScopeError);
    expect(() => forUser(fakeDb().db, "x' OR 1=1 --")).toThrow(ScopeError);
  });
});
