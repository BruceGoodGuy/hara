import { describe, expect, it } from "vitest";
import { emptyLedger, monthKey, release, reserve, RESERVATION_TTL, settle, weekKey, type QuotaLimits } from "../src/quota";

// 2026-12-15 10:00 in Vietnam (a Tuesday) = 03:00 UTC
const t0 = Date.UTC(2026, 11, 15, 3);
const paid: QuotaLimits = { capVnd: 20_000, rebuildsPerWeek: 3, newDishesPerMonth: 20 };

describe("periods in Vietnam time", () => {
  it("uses UTC+7 for month and Monday-based week keys", () => {
    expect(weekKey(t0)).toBe("2026-12-14");
    expect(monthKey(Date.UTC(2026, 10, 30, 17, 30))).toBe("2026-12"); // 00:30 on Dec 1 in Vietnam
  });
});

describe("reserve / settle / release", () => {
  it("never lets reservations plus spend exceed the cap", () => {
    let l = emptyLedger(t0);
    let r = reserve(l, { id: "a", kind: "other", estimateVnd: 15_000, now: t0 }, paid);
    expect(r.ok).toBe(true);
    l = r.ledger;
    r = reserve(l, { id: "b", kind: "other", estimateVnd: 6_000, now: t0 }, paid);
    expect(r).toMatchObject({ ok: false, reason: "cap", resetsAt: Date.UTC(2026, 11, 31, 17) });
    l = settle(l, "a", 12_000, t0);
    expect(reserve(l, { id: "b", kind: "other", estimateVnd: 6_000, now: t0 }, paid).ok).toBe(true);
  });

  it("limits rebuilds per week and resets on Monday 00:00 Vietnam time", () => {
    let l = emptyLedger(t0);
    for (const id of ["1", "2", "3"]) l = reserve(l, { id, kind: "rebuild", estimateVnd: 100, now: t0 }, paid).ledger;
    const r = reserve(l, { id: "4", kind: "rebuild", estimateVnd: 100, now: t0 }, paid);
    expect(r).toMatchObject({ ok: false, reason: "rebuilds", resetsAt: Date.UTC(2026, 11, 20, 17) });
    for (const id of ["1", "2", "3"]) l = settle(l, id, 100, t0);
    expect(reserve(l, { id: "4", kind: "rebuild", estimateVnd: 100, now: Date.UTC(2026, 11, 20, 17) }, paid).ok).toBe(true);
  });

  it("refunds counters on release and on abandoned reservations", () => {
    let l = emptyLedger(t0);
    l = reserve(l, { id: "x", kind: "new_dish", estimateVnd: 500, now: t0 }, paid).ledger;
    expect(release(l, "x", t0).newDishes).toBe(0);
    const later = reserve(l, { id: "y", kind: "other", estimateVnd: 0, now: t0 + RESERVATION_TTL + 1 }, paid).ledger;
    expect(later.newDishes).toBe(0);
    expect(later.reservations.x).toBeUndefined();
  });

  it("is idempotent for retries and ignores double settles", () => {
    let l = reserve(emptyLedger(t0), { id: "a", kind: "rebuild", estimateVnd: 1_000, now: t0 }, paid).ledger;
    l = reserve(l, { id: "a", kind: "rebuild", estimateVnd: 1_000, now: t0 }, paid).ledger;
    expect(l.rebuilds).toBe(1);
    l = settle(l, "a", 900, t0);
    expect(settle(l, "a", 900, t0).spentVnd).toBe(900);
  });

  it("starts a new month with zero spend", () => {
    let l = settle(reserve(emptyLedger(t0), { id: "a", kind: "other", estimateVnd: 20_000, now: t0 }, paid).ledger, "a", 20_000, t0);
    expect(reserve(l, { id: "b", kind: "other", estimateVnd: 1, now: t0 }, paid).ok).toBe(false);
    l = reserve(l, { id: "b", kind: "other", estimateVnd: 1, now: Date.UTC(2027, 0, 1, 0) }, paid).ledger;
    expect(l.spentVnd).toBe(0);
  });
});
