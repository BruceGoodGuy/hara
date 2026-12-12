/**
 * AI spend and usage ledger (pure). The Durable Objects `UserQuota` and `AppBudget` hold one
 * ledger each and apply these functions inside their single-threaded storage, which gives
 * strongly consistent reserve-then-settle accounting.
 *
 * Periods follow Vietnam time (UTC+7, no daylight saving): months reset on the 1st and
 * weeks on Monday, both at 00:00 in Vietnam.
 */

export type QuotaKind = "rebuild" | "new_dish" | "other";

export interface Reservation {
  vnd: number;
  kind: QuotaKind;
  at: number;
}

export interface Ledger {
  month: string; // YYYY-MM
  week: string; // YYYY-MM-DD of the Monday
  spentVnd: number;
  rebuilds: number;
  newDishes: number;
  reservations: Record<string, Reservation>;
}

export interface QuotaLimits {
  capVnd: number;
  rebuildsPerWeek?: number;
  newDishesPerMonth?: number;
}

export type ReserveResult =
  | { ok: true; ledger: Ledger }
  | { ok: false; reason: "cap" | "rebuilds" | "new_dishes"; resetsAt: number; ledger: Ledger };

const VN_OFFSET = 7 * 3_600_000;
const DAY = 86_400_000;
/** Reservations older than this are treated as abandoned and released. */
export const RESERVATION_TTL = 15 * 60_000;

const vnDate = (now: number) => new Date(now + VN_OFFSET);
export const monthKey = (now: number) => vnDate(now).toISOString().slice(0, 7);
export function weekKey(now: number): string {
  const d = vnDate(now);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday)).toISOString().slice(0, 10);
}
function nextMonthStart(now: number): number {
  const d = vnDate(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - VN_OFFSET;
}
function nextWeekStart(now: number): number {
  return Date.parse(`${weekKey(now)}T00:00:00Z`) + 7 * DAY - VN_OFFSET;
}

export function emptyLedger(now: number): Ledger {
  return { month: monthKey(now), week: weekKey(now), spentVnd: 0, rebuilds: 0, newDishes: 0, reservations: {} };
}

/** Rolls periods forward and drops abandoned reservations. Returns a new ledger. */
export function refresh(l: Ledger, now: number): Ledger {
  const next: Ledger = { ...l, reservations: { ...l.reservations } };
  for (const [id, r] of Object.entries(next.reservations)) {
    if (now - r.at > RESERVATION_TTL) {
      delete next.reservations[id];
      if (r.kind === "rebuild") next.rebuilds = Math.max(0, next.rebuilds - 1);
      if (r.kind === "new_dish") next.newDishes = Math.max(0, next.newDishes - 1);
    }
  }
  if (next.month !== monthKey(now)) Object.assign(next, { month: monthKey(now), spentVnd: 0, newDishes: 0 });
  if (next.week !== weekKey(now)) Object.assign(next, { week: weekKey(now), rebuilds: 0 });
  return next;
}

const reservedVnd = (l: Ledger) => Object.values(l.reservations).reduce((s, r) => s + r.vnd, 0);

export function reserve(
  ledger: Ledger,
  req: { id: string; kind: QuotaKind; estimateVnd: number; now: number },
  limits: QuotaLimits,
): ReserveResult {
  if (!(req.estimateVnd >= 0) || !req.id) throw new RangeError("Invalid reservation");
  const l = refresh(ledger, req.now);
  if (l.reservations[req.id]) return { ok: true, ledger: l }; // idempotent retry
  if (req.kind === "rebuild" && limits.rebuildsPerWeek !== undefined && l.rebuilds >= limits.rebuildsPerWeek) {
    return { ok: false, reason: "rebuilds", resetsAt: nextWeekStart(req.now), ledger: l };
  }
  if (req.kind === "new_dish" && limits.newDishesPerMonth !== undefined && l.newDishes >= limits.newDishesPerMonth) {
    return { ok: false, reason: "new_dishes", resetsAt: nextMonthStart(req.now), ledger: l };
  }
  if (l.spentVnd + reservedVnd(l) + req.estimateVnd > limits.capVnd) {
    return { ok: false, reason: "cap", resetsAt: nextMonthStart(req.now), ledger: l };
  }
  l.reservations[req.id] = { vnd: req.estimateVnd, kind: req.kind, at: req.now };
  if (req.kind === "rebuild") l.rebuilds += 1;
  if (req.kind === "new_dish") l.newDishes += 1;
  return { ok: true, ledger: l };
}

/** Records the real cost of a finished call. Unknown ids are ignored (already settled). */
export function settle(ledger: Ledger, id: string, actualVnd: number, now: number): Ledger {
  if (!(actualVnd >= 0)) throw new RangeError("Invalid cost");
  const l = refresh(ledger, now);
  if (!l.reservations[id]) return l;
  delete l.reservations[id];
  l.spentVnd += actualVnd;
  return l;
}

/** Cancels a reservation whose call failed before costing anything; counters are refunded. */
export function release(ledger: Ledger, id: string, now: number): Ledger {
  const l = refresh(ledger, now);
  const r = l.reservations[id];
  if (!r) return l;
  delete l.reservations[id];
  if (r.kind === "rebuild") l.rebuilds = Math.max(0, l.rebuilds - 1);
  if (r.kind === "new_dish") l.newDishes = Math.max(0, l.newDishes - 1);
  return l;
}
