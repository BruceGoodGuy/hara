/**
 * Data-access guard rails shared by the API.
 *
 * `forUser` is the only way repository code should run a query on user-owned rows:
 * the user id always comes from the verified session and is bound as `?1`, and the SQL
 * must filter on `user_id = ?1`. This makes "forgot the WHERE user_id" (IDOR) a thrown
 * error in tests instead of a data leak in production. It is a guard rail, not a proof:
 * reviewers still check that the filter is not bypassed (for example with OR).
 */

/** The subset of the D1 API this module needs (keeps tests free of the Workers runtime). */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results: T[] }>;
      run(): Promise<unknown>;
    };
  };
}

export class ScopeError extends Error {
  override name = "ScopeError";
}

const USER_FILTER = /\buser_id\s*=\s*\?1\b/;
const ID_SHAPE = /^[A-Za-z0-9_-]{8,64}$/;

export interface UserScopedDb {
  readonly userId: string;
  first<T>(sql: string, ...params: unknown[]): Promise<T | null>;
  all<T>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<void>;
}

export function forUser(db: D1Like, userId: string): UserScopedDb {
  if (!ID_SHAPE.test(userId)) throw new ScopeError("Invalid user id");
  const stmt = (sql: string, params: unknown[]) => {
    if (!USER_FILTER.test(sql)) throw new ScopeError("User-scoped SQL must filter on user_id = ?1");
    return db.prepare(sql).bind(userId, ...params);
  };
  return {
    userId,
    first: async (sql, ...p) => stmt(sql, p).first(),
    all: async (sql, ...p) => (await stmt(sql, p).all()).results as never,
    run: async (sql, ...p) => {
      await stmt(sql, p).run();
    },
  };
}
