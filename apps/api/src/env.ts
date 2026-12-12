/** Bindings and variables available to the API Worker. */
export interface Env {
  APP_ENV: "local" | "preview" | "staging" | "production";
  APP_VERSION: string;
}

export type AppContext = { Bindings: Env; Variables: { requestId: string } };
