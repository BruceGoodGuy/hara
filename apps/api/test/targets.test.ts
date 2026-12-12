import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const env = { APP_ENV: "local", APP_VERSION: "test" } as const;
const app = createApp();
const post = (body: unknown, type = "application/json") =>
  app.request("/v1/targets/preview", {
    method: "POST",
    headers: { "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }, env);

const valid = { sex: "male", age: 30, heightCm: 175, weightKg: 70, activity: "sedentary_training", goal: "lose" };

describe("POST /v1/targets/preview", () => {
  it("returns targets for a valid body", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    const t = (await res.json()) as { kcal: number; proteinG: number };
    expect(t.kcal).toBe(2253);
    expect(t.proteinG).toBe(154);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("rejects unknown fields (mass assignment)", async () => {
    const res = await post({ ...valid, isAdmin: true });
    expect(res.status).toBe(422);
  });

  it("rejects out-of-range values with field names only", async () => {
    const res = await post({ ...valid, weightKg: 1000 });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { detail: string };
    expect(body.detail).toBe("weightKg");
  });

  it("returns the domain error code for under-16s", async () => {
    const res = await post({ ...valid, age: 15 });
    expect(((await res.json()) as { code: string }).code).toBe("under_16");
  });

  it("requires JSON", async () => {
    expect((await post("sex=male", "application/x-www-form-urlencoded")).status).toBe(415);
    expect((await post("{not json")).status).toBe(400);
  });
});
