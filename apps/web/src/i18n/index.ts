import en from "./en.json";
import vi from "./vi.json";

export type Locale = "vi" | "en";
export type MessageKey = keyof typeof vi;

const messages: Record<Locale, Record<MessageKey, string>> = { vi, en };

export function t(locale: Locale, key: MessageKey): string {
  return messages[locale][key];
}

/** All messages whose key starts with `prefix`, for passing to a client script. */
export function pick(locale: Locale, prefix: string): Partial<Record<MessageKey, string>> {
  return Object.fromEntries(Object.entries(messages[locale]).filter(([k]) => k.startsWith(prefix)));
}
