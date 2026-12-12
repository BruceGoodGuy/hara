import { encryptField, importKek } from "@hara/crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { audit } from "../audit";
import type { AppContext } from "../env";
import { problem } from "../problem";
import { googleProfile, NotConfiguredError, sendSignInEmail, verifyTurnstile } from "./external";
import { hmac, normalizeEmail, pkceChallenge, randomToken, sha256 } from "./primitives";
import { endSession, requireSession, sameOrigin, startSession } from "./session";

const LINK_TTL = 15 * 60_000;
const LINK_LIMIT = 5; // per email per 15 minutes (AC6); a per-IP edge rule is added at deploy
const LINK_COOKIE = "hara_link";
const OAUTH_COOKIE = "hara_oauth";
const OPTIONAL_PURPOSES = ["health_data", "ai_processing", "marketing"] as const;

function config(c: Context<AppContext>) {
  const { DB, EMAIL_HASH_KEY, PII_KEY, APP_ORIGIN } = c.env;
  if (!DB || !EMAIL_HASH_KEY || !PII_KEY || !APP_ORIGIN) throw new NotConfiguredError("DB/EMAIL_HASH_KEY/PII_KEY/APP_ORIGIN");
  return { db: DB, hashKey: EMAIL_HASH_KEY, piiKey: PII_KEY, origin: APP_ORIGIN, terms: c.env.TERMS_VERSION ?? "2026-12" };
}

const cookieOpts = (maxAgeS: number) =>
  ({ prefix: "host", httpOnly: true, secure: true, sameSite: "Lax", path: "/", maxAge: maxAgeS }) as const;

/**
 * Finds the user for a verified email, or creates one when sign-up consent was given.
 * Returns null for an unknown email without consent (the caller sends them to sign up).
 */
async function findOrCreateUser(
  c: Context<AppContext>,
  emailHash: string,
  emailEnc: string,
  signupTerms: string | null,
): Promise<{ id: string; created: boolean } | null> {
  const { db } = config(c);
  const found = await db.prepare("SELECT id FROM users WHERE email_hash = ?1").bind(emailHash).first<{ id: string }>();
  if (found) return { id: found.id, created: false };
  if (!signupTerms) return null;
  const id = `u_${randomToken(12)}`;
  const now = Date.now();
  await db.prepare("INSERT INTO users (id, email_hash, email_enc, created_at) VALUES (?1, ?2, ?3, ?4)").bind(id, emailHash, emailEnc, now).run();
  await db
    .prepare("INSERT INTO consents (user_id, purpose, version, granted_at, source) VALUES (?1, 'terms', ?2, ?3, 'signup')")
    .bind(id, signupTerms, now)
    .run();
  return { id, created: true };
}

const linkRequest = z.strictObject({
  email: z.string().trim().max(254).pipe(z.email()),
  ageConfirmed: z.boolean(),
  termsAccepted: z.literal(true),
  turnstileToken: z.string().min(1).max(4096),
});

export const auth = new Hono<AppContext>();

export function onAuthError(err: Error, c: Context<AppContext>) {
  if (err instanceof NotConfiguredError) {
    console.error(JSON.stringify({ level: "error", requestId: c.get("requestId"), message: `not configured: ${err.message}` }));
    return problem(c, 503, "not_configured", "This service is not configured");
  }
  console.error(JSON.stringify({ level: "error", requestId: c.get("requestId"), message: err.message }));
  return problem(c, 500, "internal_error", "Something went wrong");
}
auth.onError(onAuthError);

auth.post("/magic-link", sameOrigin, async (c) => {
  const parsed = linkRequest.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return problem(c, 422, "validation_failed", "Invalid request");
  // AC4: under 16 — refuse before anything (including the email) is stored or sent.
  if (!parsed.data.ageConfirmed) return problem(c, 422, "under_16", "Hara is for people aged 16 and over");
  const cfg = config(c);
  if (!(await verifyTurnstile(c.env, parsed.data.turnstileToken, c.req.header("cf-connecting-ip")))) {
    return problem(c, 400, "turnstile_failed", "Verification failed");
  }
  const email = normalizeEmail(parsed.data.email);
  const emailHash = await hmac(cfg.hashKey, "email", email);
  const now = Date.now();
  const recent = await cfg.db
    .prepare("SELECT count(*) AS n FROM verifications WHERE email_hash = ?1 AND created_at > ?2")
    .bind(emailHash, now - LINK_TTL)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= LINK_LIMIT) return problem(c, 429, "too_many_requests", "Try again later");

  const token = randomToken();
  const browser = getCookie(c, LINK_COOKIE, "host") ?? randomToken();
  const emailEnc = await encryptField(await importKek(cfg.piiKey), emailHash, "email", email);
  await cfg.db
    .prepare(
      "INSERT INTO verifications (token_hash, email_hash, email_enc, browser_hash, terms_version, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .bind(await sha256(token), emailHash, emailEnc, await sha256(browser), cfg.terms, now, now + LINK_TTL)
    .run();
  setCookie(c, LINK_COOKIE, browser, cookieOpts(LINK_TTL / 1000));
  await sendSignInEmail(c.env, email, `${cfg.origin}/api/v1/auth/magic-link/verify?token=${token}`);
  await audit(c, "auth.link_requested", { type: "system" });
  // Same answer whether or not the email has an account.
  return c.json({ status: "sent" }, 202);
});

auth.get("/magic-link/verify", async (c) => {
  const cfg = config(c);
  const fail = () => c.redirect(`${cfg.origin}/dang-nhap?error=link`, 303);
  const token = c.req.query("token");
  const browser = getCookie(c, LINK_COOKIE, "host");
  if (!token || !browser) return fail();
  const now = Date.now();
  // Single use: the update succeeds once, and only before expiry (AC2).
  const row = await cfg.db
    .prepare(
      `UPDATE verifications SET used_at = ?1 WHERE token_hash = ?2 AND used_at IS NULL AND expires_at > ?1
       RETURNING email_hash, email_enc, browser_hash, terms_version`,
    )
    .bind(now, await sha256(token))
    .first<{ email_hash: string; email_enc: string; browser_hash: string; terms_version: string }>();
  if (!row || row.browser_hash !== (await sha256(browser))) return fail();
  const user = await findOrCreateUser(c, row.email_hash, row.email_enc, row.terms_version);
  if (!user) return fail();
  deleteCookie(c, LINK_COOKIE, { prefix: "host", secure: true, path: "/" });
  await startSession(c, user.id);
  await audit(c, user.created ? "auth.signup" : "auth.signin", { type: "user", id: user.id }, { method: "link" });
  return c.redirect(`${cfg.origin}/app`, 303);
});

auth.get("/google", (c) => {
  const cfg = config(c);
  if (!c.env.GOOGLE_CLIENT_ID) throw new NotConfiguredError("GOOGLE_CLIENT_ID");
  const state = randomToken();
  const verifier = randomToken();
  // The sign-up form passes age and terms answers; they only matter for a new account.
  const signup = c.req.query("age") === "16plus" && c.req.query("terms") === "accepted" ? "1" : "0";
  setCookie(c, OAUTH_COOKIE, `${state}.${verifier}.${signup}`, cookieOpts(600));
  return pkceChallenge(verifier).then((challenge) => {
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID!,
      redirect_uri: `${cfg.origin}/api/v1/auth/callback/google`,
      response_type: "code",
      scope: "openid email",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
    }).toString();
    return c.redirect(url.toString(), 302);
  });
});

auth.get("/callback/google", async (c) => {
  const cfg = config(c);
  const fail = (why = "google") => c.redirect(`${cfg.origin}/dang-nhap?error=${why}`, 303);
  const [state, verifier, signup] = (getCookie(c, OAUTH_COOKIE, "host") ?? "").split(".");
  deleteCookie(c, OAUTH_COOKIE, { prefix: "host", secure: true, path: "/" });
  const code = c.req.query("code");
  // AC3: a missing or mismatched state is refused before any call to Google.
  if (!state || !verifier || !code || c.req.query("state") !== state) return fail();
  const profile = await googleProfile(c.env, code, verifier, `${cfg.origin}/api/v1/auth/callback/google`).catch(() => null);
  if (!profile?.email_verified || !profile.sub) return fail();
  const linked = await cfg.db
    .prepare("SELECT user_id FROM oauth_accounts WHERE provider = 'google' AND provider_user_id = ?1")
    .bind(profile.sub)
    .first<{ user_id: string }>();
  let user = linked ? { id: linked.user_id, created: false } : null;
  if (!user) {
    const email = normalizeEmail(profile.email);
    const emailHash = await hmac(cfg.hashKey, "email", email);
    const emailEnc = await encryptField(await importKek(cfg.piiKey), emailHash, "email", email);
    user = await findOrCreateUser(c, emailHash, emailEnc, signup === "1" ? cfg.terms : null);
    if (!user) return fail("signup_needed");
    await cfg.db
      .prepare("INSERT INTO oauth_accounts (provider, provider_user_id, user_id, created_at) VALUES ('google', ?1, ?2, ?3)")
      .bind(profile.sub, user.id, Date.now())
      .run();
  }
  await startSession(c, user.id);
  await audit(c, user.created ? "auth.signup" : "auth.signin", { type: "user", id: user.id }, { method: "google" });
  return c.redirect(`${cfg.origin}/app`, 303);
});

auth.post("/logout", sameOrigin, async (c) => {
  const userId = await endSession(c);
  if (userId) await audit(c, "auth.signout", { type: "user", id: userId });
  return c.body(null, 204);
});

auth.post("/logout-all", sameOrigin, requireSession, async (c) => {
  const userId = c.get("userId")!;
  await config(c).db.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(userId).run();
  await endSession(c);
  await audit(c, "auth.signout_all", { type: "user", id: userId });
  return c.body(null, 204);
});

/** /v1/me and /v1/consents: always for the session user, never an id from the request. */
export const account = new Hono<AppContext>();
account.onError(onAuthError);
account.use("*", requireSession);

const activeConsents = (c: Context<AppContext>) =>
  config(c)
    .db.prepare("SELECT purpose, version, granted_at FROM consents WHERE user_id = ?1 AND revoked_at IS NULL ORDER BY purpose")
    .bind(c.get("userId"))
    .all<{ purpose: string; version: string; granted_at: number }>()
    .then((r) => r.results);

account.get("/me", async (c) => {
  const row = await config(c)
    .db.prepare("SELECT id, locale, created_at FROM users WHERE id = ?1")
    .bind(c.get("userId"))
    .first<{ id: string; locale: string; created_at: number }>();
  if (!row) return problem(c, 401, "unauthenticated", "Sign in required");
  return c.json({ id: row.id, locale: row.locale, createdAt: row.created_at, consents: await activeConsents(c) });
});

account.get("/consents", async (c) => c.json({ consents: await activeConsents(c) }));

account.put("/consents/:purpose", sameOrigin, async (c) => {
  const purpose = c.req.param("purpose");
  if (!OPTIONAL_PURPOSES.includes(purpose as (typeof OPTIONAL_PURPOSES)[number])) {
    return problem(c, 404, "not_found", "Unknown consent purpose");
  }
  const parsed = z.strictObject({ granted: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return problem(c, 422, "validation_failed", "Invalid request");
  const { db } = config(c);
  const userId = c.get("userId")!;
  const now = Date.now();
  await db.prepare("UPDATE consents SET revoked_at = ?1 WHERE user_id = ?2 AND purpose = ?3 AND revoked_at IS NULL").bind(now, userId, purpose).run();
  if (parsed.data.granted) {
    await db
      .prepare("INSERT INTO consents (user_id, purpose, version, granted_at, source) VALUES (?1, ?2, ?3, ?4, 'settings')")
      .bind(userId, purpose, c.env.CONSENT_VERSION ?? "2026-12", now)
      .run();
  }
  await audit(c, parsed.data.granted ? "consent.granted" : "consent.revoked", { type: "user", id: userId }, { purpose });
  return c.json({ consents: await activeConsents(c) });
});
