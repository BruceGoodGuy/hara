import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const env = { APP_ENV: "local", APP_VERSION: "test" } as const;

describe("API skeleton", () => {
  const app = createApp();

  it("GET /v1/health returns ok with the version", async () => {
    const res = await app.request("/v1/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", version: "test" });
  });

  it("unknown routes return RFC 9457 problem JSON", async () => {
    const res = await app.request("/nope", {}, env);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    const body = (await res.json()) as { code: string; requestId: string };
    expect(body.code).toBe("not_found");
    expect(body.requestId).toBeTruthy();
  });

  it("sets security headers and no-store caching", async () => {
    const res = await app.request("/v1/health", {}, env);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=63072000");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("does not leak error details", async () => {
    const a = createApp();
    a.get("/boom", () => {
      throw new Error("secret detail");
    });
    const res = await a.request("/boom", {}, env);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret detail");
  });
});
