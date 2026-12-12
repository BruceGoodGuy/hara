import type { QuotaLimits } from "@hara/core";

/** Product caps from docs/architecture.md §7 (VND per month). */
export const USER_LIMITS: Record<"trial" | "active", QuotaLimits> = {
  trial: { capVnd: 3_000, rebuildsPerWeek: 3, newDishesPerMonth: 20 },
  active: { capVnd: 20_000, rebuildsPerWeek: 3, newDishesPerMonth: 20 },
};

/** App-wide monthly ceiling; set per environment via AI_BUDGET_VND, fails closed at 0. */
export function appLimits(budgetVnd: string | undefined): QuotaLimits {
  const cap = Number(budgetVnd);
  return { capVnd: Number.isFinite(cap) && cap > 0 ? cap : 0 };
}
