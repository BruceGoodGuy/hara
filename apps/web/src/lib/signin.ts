/** Pure helpers for the sign-in page, kept out of the page so they can be unit tested. */

export type SignInMessageKey =
  | "sent" | "error.email" | "error.under_16" | "error.terms" | "error.turnstile"
  | "error.too_many" | "error.unavailable" | "error.generic"
  | "error.link" | "error.google" | "error.signup_needed";

export interface FormValues {
  email: string;
  age16: boolean;
  terms: boolean;
  turnstileToken: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks the form before sending; returns the message to show, or null when it is fine. */
export function validate(v: FormValues): SignInMessageKey | null {
  if (!EMAIL.test(v.email.trim()) || v.email.trim().length > 254) return "error.email";
  if (!v.age16) return "error.under_16";
  if (!v.terms) return "error.terms";
  if (!v.turnstileToken) return "error.turnstile";
  return null;
}

export function linkRequestBody(v: FormValues) {
  return { email: v.email.trim(), ageConfirmed: v.age16, termsAccepted: true as const, turnstileToken: v.turnstileToken };
}

/** Maps the API answer to the message shown under the form. */
export function messageForResponse(status: number, code?: string): SignInMessageKey {
  if (status === 202) return "sent";
  if (code === "under_16") return "error.under_16";
  if (code === "turnstile_failed") return "error.turnstile";
  if (status === 429) return "error.too_many";
  if (status === 503) return "error.unavailable";
  if (status === 422) return "error.email";
  return "error.generic";
}

/** Maps the `?error=` value that sign-in redirects add; unknown values show nothing. */
export function messageForRedirect(error: string | null): SignInMessageKey | null {
  const known: Record<string, SignInMessageKey> = { link: "error.link", google: "error.google", signup_needed: "error.signup_needed" };
  return error && Object.hasOwn(known, error) ? known[error]! : null;
}

/** Google sign-in URL; the sign-up answers only matter when the account is new. */
export function googleUrl(age16: boolean, terms: boolean): string {
  const q = new URLSearchParams();
  if (age16) q.set("age", "16plus");
  if (terms) q.set("terms", "accepted");
  const s = q.toString();
  return `/api/v1/auth/google${s ? `?${s}` : ""}`;
}
