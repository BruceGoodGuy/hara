import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { AppContext } from "./env";
import { problem } from "./problem";
import { account, auth } from "./auth/routes";
import { loadSession } from "./auth/session";
import { me } from "./routes/me";
import { ai } from "./routes/ai";
import { targets } from "./routes/targets";

/**
 * Builds the API application. Kept separate from the Worker entry so tests can
 * call `app.request()` without a Workers runtime.
 */
export function createApp() {
  const app = new Hono<AppContext>();

  // Request id: reuse Cloudflare's ray id when present, else generate one.
  app.use("*", async (c, next) => {
    const id = c.req.header("cf-ray") ?? crypto.randomUUID();
    c.set("requestId", id);
    await next();
    c.header("x-request-id", id);
  });

  // API responses are JSON only: lock everything else down.
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      strictTransportSecurity: "max-age=63072000; includeSubDomains; preload",
      referrerPolicy: "no-referrer",
      crossOriginResourcePolicy: "same-origin",
    }),
  );

  // User data must never be stored by shared caches. Public routes override this.
  app.use("*", async (c, next) => {
    await next();
    if (!c.res.headers.has("cache-control")) c.header("cache-control", "private, no-store");
  });

  const v1 = new Hono<AppContext>();
  v1.use("*", loadSession);
  v1.get("/health", (c) =>
    c.json({ status: "ok", version: c.env?.APP_VERSION ?? "unknown" }),
  );
  v1.route("/targets", targets);
  v1.route("/auth", auth);
  v1.route("/me", me);
  v1.route("/ai", ai);
  v1.route("/", account);
  app.route("/v1", v1);

  app.notFound((c) => problem(c, 404, "not_found", "Not found"));
  app.onError((err, c) => {
    // Log the error without request bodies (they may hold personal data).
    console.error(JSON.stringify({ level: "error", requestId: c.get("requestId"), message: err.message }));
    return problem(c, 500, "internal_error", "Something went wrong");
  });

  return app;
}
