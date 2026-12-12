import { describe, expect, it } from "vitest";
import { googleUrl, linkRequestBody, messageForRedirect, messageForResponse, validate } from "../src/lib/signin";

const ok = { email: " an@example.com ", age16: true, terms: true, turnstileToken: "t" };

describe("sign-in helpers", () => {
  it("validates in order: email, age, terms, verification", () => {
    expect(validate(ok)).toBeNull();
    expect(validate({ ...ok, email: "nope" })).toBe("error.email");
    expect(validate({ ...ok, age16: false })).toBe("error.under_16");
    expect(validate({ ...ok, terms: false })).toBe("error.terms");
    expect(validate({ ...ok, turnstileToken: "" })).toBe("error.turnstile");
  });

  it("builds the API body with a trimmed email and no extra fields", () => {
    expect(linkRequestBody(ok)).toEqual({ email: "an@example.com", ageConfirmed: true, termsAccepted: true, turnstileToken: "t" });
  });

  it("maps API answers and redirect errors to messages", () => {
    expect(messageForResponse(202)).toBe("sent");
    expect(messageForResponse(422, "under_16")).toBe("error.under_16");
    expect(messageForResponse(429, "too_many_requests")).toBe("error.too_many");
    expect(messageForResponse(503, "not_configured")).toBe("error.unavailable");
    expect(messageForResponse(500)).toBe("error.generic");
    expect(messageForRedirect("link")).toBe("error.link");
    expect(messageForRedirect("toString")).toBeNull();
    expect(messageForRedirect("<script>")).toBeNull();
  });

  it("passes sign-up answers to Google only when given", () => {
    expect(googleUrl(true, true)).toBe("/api/v1/auth/google?age=16plus&terms=accepted");
    expect(googleUrl(false, false)).toBe("/api/v1/auth/google");
  });
});
