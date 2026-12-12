/** Bindings and variables available to the API Worker. */
export interface Env {
  APP_ENV: "local" | "preview" | "staging" | "production";
  /** AI spend ledgers (Durable Object). Optional until deployed. */
  QUOTA?: DurableObjectNamespace<import("./quota/ledger-do").QuotaLedger>;
  /** App-wide monthly AI budget in VND; missing or 0 blocks all AI calls. */
  AI_BUDGET_VND?: string;
  APP_VERSION: string;
}

export type AppContext = { Bindings: Env; Variables: { requestId: string } };
