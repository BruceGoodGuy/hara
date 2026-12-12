import type { Context } from "hono";
import type { AppContext } from "./env";
import { hmac, randomToken } from "./auth/primitives";

/**
 * Insert-only audit trail in the separate hara-audit database. Identifiers only: never a
 * raw email, token or IP address (the IP is stored as a keyed hash).
 */
export async function audit(
  c: Context<AppContext>,
  action: string,
  actor: { type: "user" | "system"; id?: string },
  meta: Record<string, string | number | boolean> = {},
): Promise<void> {
  const db = c.env.AUDIT_DB;
  if (!db) return;
  const ip = c.req.header("cf-connecting-ip");
  const ipHash = ip && c.env.EMAIL_HASH_KEY ? await hmac(c.env.EMAIL_HASH_KEY, "ip", ip) : null;
  await db
    .prepare(
      "INSERT INTO audit_events (id, ts, actor_type, actor_id, action, ip_hash, request_id, meta_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )
    .bind(randomToken(16), Date.now(), actor.type, actor.id ?? null, action, ipHash, c.get("requestId"), JSON.stringify(meta))
    .run();
}
