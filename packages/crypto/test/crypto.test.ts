import { describe, expect, it } from "vitest";
import {
  CryptoFormatError, createWrappedDek, decryptField, encryptField, generateKekSecret, importKek, rewrapDek, unwrapDek,
} from "../src";

async function setup(userId = "user_a") {
  const kek = await importKek(generateKekSecret());
  const { wrapped } = await createWrappedDek(kek, 1, userId);
  const dek = await unwrapDek(kek, userId, wrapped);
  return { kek, wrapped, dek };
}

describe("field encryption", () => {
  it("round-trips a value", async () => {
    const { dek } = await setup();
    const ct = await encryptField(dek, "user_a", "weight", "72.4");
    expect(ct.startsWith("f1.")).toBe(true);
    expect(ct).not.toContain("72.4");
    expect(await decryptField(dek, "user_a", "weight", ct)).toBe("72.4");
  });

  it("uses a fresh IV each time", async () => {
    const { dek } = await setup();
    const a = await encryptField(dek, "user_a", "weight", "72.4");
    const b = await encryptField(dek, "user_a", "weight", "72.4");
    expect(a).not.toBe(b);
  });

  it("fails when the value is moved to another user or field", async () => {
    const { dek } = await setup();
    const ct = await encryptField(dek, "user_a", "weight", "72.4");
    await expect(decryptField(dek, "user_b", "weight", ct)).rejects.toThrow();
    await expect(decryptField(dek, "user_a", "conditions", ct)).rejects.toThrow();
  });

  it("detects tampering", async () => {
    const { dek } = await setup();
    const ct = await encryptField(dek, "user_a", "weight", "72.4");
    // Change the first character of the ciphertext part: all 6 of its bits are data. The last character
    // also carries unused padding bits, so changing it can leave the decoded bytes the same.
    const at = ct.lastIndexOf(".") + 1;
    const swapped = ct[at] === "A" ? "B" : "A";
    await expect(decryptField(dek, "user_a", "weight", ct.slice(0, at) + swapped + ct.slice(at + 1))).rejects.toThrow();
  });

  it("rejects unknown formats", async () => {
    const { dek } = await setup();
    await expect(decryptField(dek, "user_a", "weight", "plain-text")).rejects.toThrow(CryptoFormatError);
  });
});

describe("key wrapping", () => {
  it("cannot unwrap with another KEK or user id", async () => {
    const { wrapped } = await setup();
    const other = await importKek(generateKekSecret());
    await expect(unwrapDek(other, "user_a", wrapped)).rejects.toThrow();
    const { kek } = await setup();
    await expect(unwrapDek(kek, "user_b", wrapped)).rejects.toThrow();
  });

  it("rotation keeps existing ciphertexts readable", async () => {
    const { kek, wrapped, dek } = await setup();
    const ct = await encryptField(dek, "user_a", "weight", "72.4");
    const kek2 = await importKek(generateKekSecret());
    const re = await rewrapDek(kek, kek2, 2, "user_a", wrapped);
    expect(re.wrapped.startsWith("k1.2.")).toBe(true);
    const dek2 = await unwrapDek(kek2, "user_a", re.wrapped);
    expect(await decryptField(dek2, "user_a", "weight", ct)).toBe("72.4");
  });

  it("rejects a KEK of the wrong size", async () => {
    await expect(importKek("c2hvcnQ")).rejects.toThrow(CryptoFormatError);
  });

  it("separators in ids cannot make two fields share associated data", async () => {
    const { dek } = await setup();
    const ct = await encryptField(dek, "a:b", "c", "x");
    await expect(decryptField(dek, "a", "b:c", ct)).rejects.toThrow();
  });

  it("rejects malformed IVs and base64 as format errors", async () => {
    const { dek } = await setup();
    await expect(decryptField(dek, "user_a", "weight", "f1.AAAA.AAAA")).rejects.toThrow(CryptoFormatError);
    await expect(decryptField(dek, "user_a", "weight", "f1.A.AAAA")).rejects.toThrow(CryptoFormatError);
  });
});
