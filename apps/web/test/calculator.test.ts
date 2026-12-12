import { describe, expect, it } from "vitest";
import en from "../src/i18n/en.json";
import vi from "../src/i18n/vi.json";
import { calculate } from "../src/lib/calculator";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const base = { sex: "male", age: "30", height: "175", weight: "70", activity: "sedentary_training", goal: "lose" };

describe("calculate", () => {
  it("matches the shared core result", () => {
    const r = calculate(form(base));
    expect(r.ok && Math.round(r.targets.kcal)).toBe(2253);
  });

  it("accepts a decimal comma", () => {
    expect(calculate(form({ ...base, weight: "70,0" })).ok).toBe(true);
  });

  it("blocks weight-loss goals when the safety box is ticked", () => {
    expect(calculate(form({ ...base, safety: "on" }))).toEqual({ ok: false, error: "weight_loss_blocked" });
    expect(calculate(form({ ...base, goal: "maintain", safety: "on" })).ok).toBe(true);
  });

  it("rejects under-16s and unknown options", () => {
    expect(calculate(form({ ...base, age: "15" }))).toEqual({ ok: false, error: "under_16" });
    expect(calculate(form({ ...base, goal: "bulk" }))).toEqual({ ok: false, error: "invalid_input" });
  });
});

describe("i18n", () => {
  it("has the same keys in every language", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
  });
});
