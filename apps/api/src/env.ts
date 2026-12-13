import type { D1Like } from "@hara/db";

/**
 * Bindings and variables available to the API Worker. Store bindings and secrets are
 * optional in the type so routes that do not need them (health, targets) work without
 * them; routes that do need them answer 503 `not_configured` when one is missing.
 */
export interface Env {
  APP_ENV: "local" | "preview" | "staging" | "production";
  /** AI spend ledgers (Durable Object). Optional until deployed. */
  QUOTA?: DurableObjectNamespace<import("./quota/ledger-do").QuotaLedger>;
  /** App-wide monthly AI budget in VND; missing or 0 blocks all AI calls. */
  AI_BUDGET_VND?: string;
  APP_VERSION: string;
  /** Public origin of the web app, e.g. https://hara.app (no trailing slash). */
  APP_ORIGIN?: string;
  TERMS_VERSION?: string;
  CONSENT_VERSION?: string;
  EMAIL_FROM?: string;
  DB?: D1Like;
  AUDIT_DB?: D1Like;
  /** hara-health: encrypted weigh-ins, conditions and tokens. */
  HEALTH_DB?: D1Like;
  /** Version of HEALTH_KEK in use; bump when rotating (old DEKs are rewrapped). */
  HEALTH_KEK_VERSION?: string;
  // Secrets (names only; values are set with `wrangler secret put` by the owner).
  EMAIL_HASH_KEY?: string;
  PII_KEY?: string;
  /** Wraps per-user health data keys (base64url, 32 bytes). */
  HEALTH_KEK?: string;
  TURNSTILE_SECRET?: string;
  RESEND_API_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Anthropic API key for AI dishes. Missing means AI features answer 503 not_configured. */
  ANTHROPIC_API_KEY?: string;
  /** Optional Cloudflare AI Gateway base for Anthropic, e.g. https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/anthropic */
  AI_GATEWAY_URL?: string;
}

export type AppContext = {
  Bindings: Env;
  Variables: { requestId: string; userId?: string };
};
