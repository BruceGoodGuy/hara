/**
 * Envelope encryption for sensitive (health) fields, using WebCrypto only.
 *
 * - Each user has a random 256-bit data key (DEK). Fields are encrypted with AES-256-GCM,
 *   a fresh 96-bit IV per value, and the user id + field name as associated data, so a
 *   ciphertext copied to another user or column fails to decrypt.
 * - The DEK is stored wrapped (AES-256-GCM) by a key-encryption key (KEK) that lives only in
 *   a Worker secret. `kekVersion` allows rotation without re-encrypting every field.
 * - Deleting a user's wrapped DEK makes all their encrypted values unreadable, including
 *   copies in backups (crypto-shredding).
 *
 * Formats: field  = "f1.<iv>.<ciphertext>"; wrapped DEK = "k1.<kekVersion>.<iv>.<ciphertext>"
 * (base64url, no padding).
 */

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export class CryptoFormatError extends Error {
  override name = "CryptoFormatError";
}

function b64u(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64u(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new CryptoFormatError("Invalid base64url");
  let bin: string;
  try {
    bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    throw new CryptoFormatError("Invalid base64url");
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function ivBytes(s: string): Uint8Array<ArrayBuffer> {
  const iv = unb64u(s);
  if (iv.length !== 12) throw new CryptoFormatError("IV must be 12 bytes");
  return iv;
}

// Associated data is JSON-encoded so ids that contain separators cannot collide.
const dekAad = (userId: string) => enc.encode(JSON.stringify(["dek", userId]));
const fieldAad = (userId: string, field: string) => enc.encode(JSON.stringify(["field", userId, field]));

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

async function aesKey(raw: Uint8Array<ArrayBuffer>, usages: KeyUsage[]): Promise<CryptoKey> {
  if (raw.length !== 32) throw new CryptoFormatError("Key must be 32 bytes");
  return subtle.importKey("raw", raw, { name: "AES-GCM" }, false, usages);
}

/** Imports the KEK from its base64url secret value (32 bytes). */
export function importKek(secretB64u: string): Promise<CryptoKey> {
  return aesKey(unb64u(secretB64u), ["encrypt", "decrypt"]);
}

/** Generates a new KEK secret value (run once per environment, store as a Worker secret). */
export function generateKekSecret(): string {
  return b64u(randomBytes(32));
}

export interface WrappedDek {
  wrapped: string;
  kekVersion: number;
}

/** Creates a new user DEK and returns it wrapped by the KEK. */
export async function createWrappedDek(kek: CryptoKey, kekVersion: number, userId: string): Promise<WrappedDek> {
  return wrapDek(kek, kekVersion, userId, randomBytes(32));
}

async function wrapDek(kek: CryptoKey, kekVersion: number, userId: string, raw: Uint8Array<ArrayBuffer>): Promise<WrappedDek> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv, additionalData: dekAad(userId) }, kek, raw),
  );
  return { wrapped: `k1.${kekVersion}.${b64u(iv)}.${b64u(ct)}`, kekVersion };
}

async function unwrapRaw(kek: CryptoKey, userId: string, wrapped: string): Promise<Uint8Array<ArrayBuffer>> {
  const parts = wrapped.split(".");
  if (parts.length !== 4 || parts[0] !== "k1") throw new CryptoFormatError("Unknown wrapped key format");
  const iv = ivBytes(parts[2]!);
  const ct = unb64u(parts[3]!);
  return new Uint8Array(
    await subtle.decrypt({ name: "AES-GCM", iv, additionalData: dekAad(userId) }, kek, ct),
  );
}

/** Unwraps a user's DEK for field encryption. Throws if the KEK or user id is wrong. */
export async function unwrapDek(kek: CryptoKey, userId: string, wrapped: string): Promise<CryptoKey> {
  return aesKey(await unwrapRaw(kek, userId, wrapped), ["encrypt", "decrypt"]);
}

/** Re-wraps a DEK under a new KEK version (key rotation). Field ciphertexts stay valid. */
export async function rewrapDek(
  oldKek: CryptoKey, newKek: CryptoKey, newVersion: number, userId: string, wrapped: string,
): Promise<WrappedDek> {
  return wrapDek(newKek, newVersion, userId, await unwrapRaw(oldKek, userId, wrapped));
}

export async function encryptField(dek: CryptoKey, userId: string, field: string, plaintext: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv, additionalData: fieldAad(userId, field) }, dek, enc.encode(plaintext)),
  );
  return `f1.${b64u(iv)}.${b64u(ct)}`;
}

export async function decryptField(dek: CryptoKey, userId: string, field: string, value: string): Promise<string> {
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "f1") throw new CryptoFormatError("Unknown field format");
  const pt = await subtle.decrypt(
    { name: "AES-GCM", iv: ivBytes(parts[1]!), additionalData: fieldAad(userId, field) },
    dek,
    unb64u(parts[2]!),
  );
  return dec.decode(pt);
}
