import type { Env } from "../env";

/** Thrown when a required secret or binding is missing; mapped to 503 by the routes. */
export class NotConfiguredError extends Error {
  override name = "NotConfiguredError";
}

/**
 * Verifies a Turnstile token. Without a secret this passes only in local development,
 * so a misconfigured deployment fails closed.
 */
export async function verifyTurnstile(env: Env, token: string, ip?: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET) {
    if (env.APP_ENV === "local") return true;
    throw new NotConfiguredError("TURNSTILE_SECRET");
  }
  const body = new FormData();
  body.set("secret", env.TURNSTILE_SECRET);
  body.set("response", token);
  if (ip) body.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  if (!res.ok) return false;
  return ((await res.json()) as { success?: boolean }).success === true;
}

/**
 * Sends the sign-in link. Without an email provider key the link is printed to the local
 * dev console only; any other environment fails closed.
 */
export async function sendSignInEmail(env: Env, to: string, link: string): Promise<void> {
  const subject = "Đăng nhập Hara / Sign in to Hara";
  const text = `Mở liên kết này trong 15 phút để đăng nhập Hara:\n${link}\n\nOpen this link within 15 minutes to sign in to Hara. If you did not ask for it, ignore this email.`;
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.APP_ENV === "local") {
      console.log(`[local only] sign-in link: ${link}`);
      return;
    }
    throw new NotConfiguredError("RESEND_API_KEY/EMAIL_FROM");
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }),
  });
  if (!res.ok) throw new Error(`email provider returned ${res.status}`);
}

export interface GoogleProfile {
  sub: string;
  email: string;
  email_verified: boolean;
}

/** Exchanges an authorization code (PKCE) and reads the verified email from Google. */
export async function googleProfile(env: Env, code: string, verifier: string, redirectUri: string): Promise<GoogleProfile> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new NotConfiguredError("GOOGLE_CLIENT_ID/SECRET");
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
    }),
  });
  if (!tokenRes.ok) throw new Error(`google token returned ${tokenRes.status}`);
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) throw new Error("google token missing");
  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${access_token}` },
  });
  if (!infoRes.ok) throw new Error(`google userinfo returned ${infoRes.status}`);
  return (await infoRes.json()) as GoogleProfile;
}
