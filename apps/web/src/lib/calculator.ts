import { computeTargets, TargetError, type Activity, type Goal, type Sex, type Targets } from "@hara/core";

const SEX: readonly Sex[] = ["male", "female"];
const ACTIVITY: readonly Activity[] = ["sedentary", "sedentary_training", "active", "very_active"];
const GOAL: readonly Goal[] = ["lose", "cut_preserve", "maintain", "muscle", "gain"];

export type CalcOutcome =
  | { ok: true; targets: Targets }
  | { ok: false; error: "under_16" | "weight_loss_blocked" | "invalid_input" };

function oneOf<T extends string>(list: readonly T[], v: FormDataEntryValue | null): T | undefined {
  return list.find((x) => x === v);
}

/** Reads the calculator form and runs the shared target calculation. Never throws. */
export function calculate(form: FormData): CalcOutcome {
  const sex = oneOf(SEX, form.get("sex"));
  const activity = oneOf(ACTIVITY, form.get("activity"));
  const goal = oneOf(GOAL, form.get("goal"));
  const num = (k: string) => Number(String(form.get(k) ?? "").replace(",", "."));
  if (!sex || !activity || !goal) return { ok: false, error: "invalid_input" };
  try {
    const targets = computeTargets({
      sex,
      activity,
      goal,
      age: num("age"),
      heightCm: num("height"),
      weightKg: num("weight"),
      weightLossBlocked: form.get("safety") === "on",
    });
    return { ok: true, targets };
  } catch (e) {
    if (e instanceof TargetError) return { ok: false, error: e.code };
    throw e;
  }
}
