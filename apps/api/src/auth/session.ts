import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppContext } from "../env";
import { problem } from "../problem";
import { randomToken, sha256 } from "./primitives";

export const SESSION_COOKIE = "hara_session"; // sent as __Host-hara_session
const DAY = 86_400_000;
export const SESSION_TTL = 30 * DAY;

/** Creates a session (new random id; only its hash is stored) and sets the cookie. */
export async function startSession(c: Context<AppContext>, userId: string): Promise<void> {
  const token = randomToken();
  const now = Date.now();
  await c.env.DB!.prepare(
    "INSERT INTO sessions (id_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?1, ?2, ?3, ?3, ?4)",
  )
    .bind(await sha256(token), userId, now, now + SESSION_TTL)
    .run();
  setCookie(c, SESSION_COOKIE, token, {
    prefix: "host",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_TTL / 1000,
  });
}

export async function endSession(c: Context<AppContext>): Promise<string | undefined> {
  const token = getCookie(c, SESSION_COOKIE, "host");
  deleteCookie(c, SESSION_COOKIE, { prefix: "host", secure: true, path: "/" });
  if (!token || !c.env.DB) return undefined;
  const row = await c.env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?1 RETURNING user_id")
    .bind(await sha256(token))
    .first<{ user_id: string }>();
  return row?.user_id;
}

/** Loads the session if there is one. Renews it at most once a day (sliding expiry). */
export const loadSession: MiddlewareHandler<AppContext> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE, "host");
  if (token && c.env.DB) {
    const now = Date.now();
    const idHash = await sha256(token);
    const row = await c.env.DB.prepare(
      `SELECT s.user_id, s.last_seen_at FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id_hash = ?1 AND s.expires_at > ?2 AND u.status = 'active'`,
    )
      .bind(idHash, now)
      .first<{ user_id: string; last_seen_at: number }>();
    if (row) {
      c.set("userId", row.user_id);
      if (now - row.last_seen_at > DAY) {
        await c.env.DB.prepare("UPDATE sessions SET last_seen_at = ?1, expires_at = ?2 WHERE id_hash = ?3")
          .bind(now, now + SESSION_TTL, idHash)
          .run();
      }
    }
  }
  await next();
};

export const requireSession: MiddlewareHandler<AppContext> = async (c, next) => {
  if (!c.get("userId")) return problem(c, 401, "unauthenticated", "Sign in required");
  await next();
};

/**
 * CSRF defence for cookie-authenticated writes: the Origin header must be our own origin.
 * SameSite=Lax already blocks most cross-site POSTs; this closes the rest.
 */
export const sameOrigin: MiddlewareHandler<AppContext> = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    if (!c.env.APP_ORIGIN || origin !== c.env.APP_ORIGIN) {
      return problem(c, 403, "bad_origin", "Request origin not allowed");
    }
  }
  await next();
};
