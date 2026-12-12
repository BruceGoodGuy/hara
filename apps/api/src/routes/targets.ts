import { Hono } from "hono";
import { z } from "zod";
import { TargetError, computeTargets, type TargetInput } from "@hara/core";
import type { AppContext } from "../env";
import { problem } from "../problem";

/**
 * POST /v1/targets/preview — stateless target calculation for onboarding.
 * Nothing is stored and no sign-in is needed; the body is validated strictly and
 * unknown fields are rejected. Rate limiting is applied at the edge (WAF rule).
 */
const TargetInputSchema = z
  .object({
    sex: z.enum(["male", "female"]),
    age: z.number().int().min(0).max(120),
    heightCm: z.number().min(120).max(230),
    weightKg: z.number().min(30).max(300),
    activity: z.enum(["sedentary", "sedentary_training", "active", "very_active"]),
    goal: z.enum(["lose", "cut_preserve", "maintain", "muscle", "gain"]),
    bodyFatPct: z.number().min(3).max(70).optional(),
    cutRatePctPerWeek: z.number().gt(0).max(1).optional(),
    weightLossBlocked: z.boolean().optional(),
    proteinOverrideGPerKg: z.number().gt(0).max(3.5).optional(),
  })
  .strict();

export const targets = new Hono<AppContext>();

targets.post("/preview", async (c) => {
  if (!c.req.header("content-type")?.startsWith("application/json")) {
    return problem(c, 415, "unsupported_media_type", "Send JSON");
  }
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return problem(c, 400, "invalid_json", "Body is not valid JSON");
  }
  const parsed = TargetInputSchema.safeParse(raw);
  if (!parsed.success) {
    return problem(c, 422, "validation_failed", "Some fields are missing or out of range",
      parsed.error.issues.map((i) => i.path.join(".")).join(", "));
  }
  try {
    // exactOptionalPropertyTypes: drop undefined keys before handing to core.
    const input = Object.fromEntries(
      Object.entries(parsed.data).filter(([, v]) => v !== undefined),
    ) as unknown as TargetInput;
    return c.json(computeTargets(input));
  } catch (err) {
    if (err instanceof TargetError) return problem(c, 422, err.code, err.message);
    throw err;
  }
});
