import { generateKekSecret } from "@hara/crypto";
import { testD1 } from "@hara/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";

const ORIGIN = "https://hara.test";
const app = createApp();
let env: Record<string, unknown>;
let links: string[];

beforeEach(() => {
  env = {
    APP_ENV: "local",
    APP_VERSION: "test",
    APP_ORIGIN: ORIGIN,
    DB: testD1("core"),
    AUDIT_DB: testD1("audit"),
    EMAIL_HASH_KEY: generateKekSecret(),
    PII_KEY: generateKekSecret(),
  };
  links = [];
  vi.spyOn(console, "log").mockImplementation((msg: string) => {
    const m = /sign-in link: (\S+)/.exec(msg);
    if (m) links.push(m[1]!);
  });
});
afterEach(() => vi.restoreAllMocks());

const db = () => (env.DB as ReturnType<typeof testD1>).raw;
const auditRows = () => (env.AUDIT_DB as ReturnType<typeof testD1>).raw.prepare("SELECT action, meta_json FROM audit_events").all() as { action: string; meta_json: string }[];

function cookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const i = pair!.indexOf("=");
    out[pair!.slice(0, i)] = pair!.slice(i + 1);
  }
  return out;
}
const cookieHeader = (jar: Record<string, string>) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");

const body = { email: "An.Nguyen@Example.com ", ageConfirmed: true, termsAccepted: true, turnstileToken: "t" };
function requestLink(b: unknown = body, jar: Record<string, string> = {}) {
  return app.request("/v1/auth/magic-link", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, cookie: cookieHeader(jar) },
    body: JSON.stringify(b),
  }, env);
}
function open(link: string, jar: Record<string, string>) {
  const u = new URL(link);
  return app.request(u.pathname.replace(/^\/api/, "") + u.search, { headers: { cookie: cookieHeader(jar) } }, env);
}

async function signIn(): Promise<Record<string, string>> {
  const r1 = await requestLink();
  const jar = cookies(r1);
  const r2 = await open(links.at(-1)!, jar);
  return { ...cookies(r2) };
}

describe("magic link", () => {
  it("AC1: creates the account and a secure session cookie in the same browser", async () => {
    const r1 = await requestLink();
    expect(r1.status).toBe(202);
    const r2 = await open(links[0]!, cookies(r1));
    expect(r2.status).toBe(303);
    expect(r2.headers.get("location")).toBe(`${ORIGIN}/app`);
    const set = r2.headers.getSetCookie().find((c) => c.startsWith("__Host-hara_session="))!;
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/Secure/);
    expect(set).toMatch(/SameSite=Lax/);
    expect(set).toMatch(/Path=\//);
    const user = db().prepare("SELECT email_hash, email_enc FROM users").get() as { email_hash: string; email_enc: string };
    expect(user.email_enc.startsWith("f1.")).toBe(true);
    expect(JSON.stringify(db().prepare("SELECT * FROM users").all())).not.toMatch(/example\.com/i);
  });

  it("AC1: refuses the link in a different browser", async () => {
    await requestLink();
    const r = await open(links[0]!, { "__Host-hara_link": "other-browser" });
    expect(r.headers.get("location")).toBe(`${ORIGIN}/dang-nhap?error=link`);
    expect(db().prepare("SELECT count(*) AS n FROM users").get()).toEqual({ n: 0 });
  });

  it("AC2: a used or expired link fails with no session", async () => {
    const jar = cookies(await requestLink());
    await open(links[0]!, jar);
    const again = await open(links[0]!, jar);
    expect(again.headers.get("location")).toBe(`${ORIGIN}/dang-nhap?error=link`);
    expect(again.headers.getSetCookie().some((c) => c.startsWith("__Host-hara_session="))).toBe(false);

    const jar2 = cookies(await requestLink());
    db().exec("UPDATE verifications SET expires_at = 0 WHERE used_at IS NULL");
    const expired = await open(links[1]!, jar2);
    expect(expired.headers.get("location")).toBe(`${ORIGIN}/dang-nhap?error=link`);
  });

  it("AC4: under 16 stores nothing and sends nothing", async () => {
    const r = await requestLink({ ...body, ageConfirmed: false });
    expect(r.status).toBe(422);
    expect(db().prepare("SELECT count(*) AS n FROM verifications").get()).toEqual({ n: 0 });
    expect(links).toHaveLength(0);
  });

  it("AC5: terms are required and recorded at sign-up; health consent is separate", async () => {
    expect((await requestLink({ ...body, termsAccepted: false })).status).toBe(422);
    await signIn();
    const rows = db().prepare("SELECT purpose, source FROM consents").all();
    expect(rows).toEqual([{ purpose: "terms", source: "signup" }]);
  });

  it("AC6: the 6th request in 15 minutes is refused the same way for any email", async () => {
    for (let i = 0; i < 5; i++) expect((await requestLink()).status).toBe(202);
    expect((await requestLink()).status).toBe(429);
  });

  it("refuses cross-origin posts", async () => {
    const r = await app.request("/v1/auth/magic-link", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.test" },
      body: JSON.stringify(body),
    }, env);
    expect(r.status).toBe(403);
  });

  it("fails closed outside local development when email or Turnstile is not configured", async () => {
    env.APP_ENV = "production";
    expect((await requestLink()).status).toBe(503);
  });
});

describe("sessions and account", () => {
  it("AC7: sign-out revokes the session server-side; sign out everywhere revokes all", async () => {
    const a = await signIn();
    const b = await signIn();
    const me = (jar: Record<string, string>) => app.request("/v1/me", { headers: { cookie: cookieHeader(jar) } }, env);
    expect((await me(a)).status).toBe(200);
    await app.request("/v1/auth/logout", { method: "POST", headers: { origin: ORIGIN, cookie: cookieHeader(a) } }, env);
    expect((await me(a)).status).toBe(401);
    expect((await me(b)).status).toBe(200);
    const c = await signIn();
    await app.request("/v1/auth/logout-all", { method: "POST", headers: { origin: ORIGIN, cookie: cookieHeader(c) } }, env);
    expect((await me(b)).status).toBe(401);
    expect(db().prepare("SELECT count(*) AS n FROM sessions").get()).toEqual({ n: 0 });
  });

  it("stores only hashes of session ids and link tokens", async () => {
    const jar = await signIn();
    const token = jar["__Host-hara_session"]!;
    expect(JSON.stringify(db().prepare("SELECT * FROM sessions").all())).not.toContain(token);
    expect(JSON.stringify(db().prepare("SELECT * FROM verifications").all())).not.toContain(new URL(links[0]!).searchParams.get("token")!);
  });

  it("health-data consent can be granted and revoked separately", async () => {
    const jar = await signIn();
    const put = (granted: boolean) =>
      app.request("/v1/consents/health_data", {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie: cookieHeader(jar) },
        body: JSON.stringify({ granted }),
      }, env);
    const g = (await (await put(true)).json()) as { consents: { purpose: string }[] };
    expect(g.consents.map((x) => x.purpose)).toEqual(["health_data", "terms"]);
    const r = (await (await put(false)).json()) as { consents: { purpose: string }[] };
    expect(r.consents.map((x) => x.purpose)).toEqual(["terms"]);
    const terms = await app.request("/v1/consents/terms", {
      method: "PUT",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie: cookieHeader(jar) },
      body: JSON.stringify({ granted: false }),
    }, env);
    expect(terms.status).toBe(404);
  });

  it("AC8: audit events carry no raw email or token", async () => {
    await signIn();
    const rows = auditRows();
    expect(rows.map((r) => r.action)).toEqual(["auth.link_requested", "auth.signup"]);
    expect(JSON.stringify(rows)).not.toMatch(/example\.com/i);
  });

  it("returns 401 without a session", async () => {
    expect((await app.request("/v1/me", {}, env)).status).toBe(401);
  });
});

describe("google", () => {
  it("AC3: refuses a callback whose state does not match", async () => {
    env.GOOGLE_CLIENT_ID = "id";
    env.GOOGLE_CLIENT_SECRET = "secret";
    const start = await app.request("/v1/auth/google?age=16plus&terms=accepted", {}, env);
    const loc = new URL(start.headers.get("location")!);
    expect(loc.hostname).toBe("accounts.google.com");
    expect(loc.searchParams.get("code_challenge_method")).toBe("S256");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const bad = await app.request("/v1/auth/callback/google?code=c&state=wrong", { headers: { cookie: cookieHeader(cookies(start)) } }, env);
    expect(bad.headers.get("location")).toBe(`${ORIGIN}/dang-nhap?error=google`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("signs in a new user with a verified Google email when sign-up answers were given", async () => {
    env.GOOGLE_CLIENT_ID = "id";
    env.GOOGLE_CLIENT_SECRET = "secret";
    const start = await app.request("/v1/auth/google?age=16plus&terms=accepted", {}, env);
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).includes("/token")
        ? Response.json({ access_token: "at" })
        : Response.json({ sub: "g-1", email: "b@example.com", email_verified: true }),
    );
    const cb = await app.request(`/v1/auth/callback/google?code=c&state=${state}`, { headers: { cookie: cookieHeader(cookies(start)) } }, env);
    expect(cb.headers.get("location")).toBe(`${ORIGIN}/app`);
    expect(db().prepare("SELECT provider FROM oauth_accounts").all()).toEqual([{ provider: "google" }]);
  });

  it("does not create an account from Google without the sign-up answers", async () => {
    env.GOOGLE_CLIENT_ID = "id";
    env.GOOGLE_CLIENT_SECRET = "secret";
    const start = await app.request("/v1/auth/google", {}, env);
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).includes("/token")
        ? Response.json({ access_token: "at" })
        : Response.json({ sub: "g-2", email: "c@example.com", email_verified: true }),
    );
    const cb = await app.request(`/v1/auth/callback/google?code=c&state=${state}`, { headers: { cookie: cookieHeader(cookies(start)) } }, env);
    expect(cb.headers.get("location")).toBe(`${ORIGIN}/dang-nhap?error=signup_needed`);
    expect(db().prepare("SELECT count(*) AS n FROM users").get()).toEqual({ n: 0 });
  });
});
