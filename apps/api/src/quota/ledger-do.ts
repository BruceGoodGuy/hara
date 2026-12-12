import { DurableObject } from "cloudflare:workers";
import { emptyLedger, release, reserve, settle, type Ledger, type QuotaKind, type QuotaLimits, type ReserveResult } from "@hara/core";

/**
 * One AI spend ledger per Durable Object instance (SQLite-backed, Free plan compatible).
 * Name instances `user:<userId>` for per-user quotas and `app:global` for the app-wide
 * monthly budget. A request must reserve in both before calling the model, then settle
 * (or release on failure) in both. Calls on one instance run one at a time, so a check and
 * its update can never interleave.
 */
export class QuotaLedger extends DurableObject {
  private async load(now: number): Promise<Ledger> {
    return (await this.ctx.storage.get<Ledger>("ledger")) ?? emptyLedger(now);
  }

  async reserve(req: { id: string; kind: QuotaKind; estimateVnd: number }, limits: QuotaLimits): Promise<ReserveResult> {
    const result = reserve(await this.load(Date.now()), { ...req, now: Date.now() }, limits);
    await this.ctx.storage.put("ledger", result.ledger);
    return result;
  }

  async settle(id: string, actualVnd: number): Promise<void> {
    await this.ctx.storage.put("ledger", settle(await this.load(Date.now()), id, actualVnd, Date.now()));
  }

  async release(id: string): Promise<void> {
    await this.ctx.storage.put("ledger", release(await this.load(Date.now()), id, Date.now()));
  }
}
