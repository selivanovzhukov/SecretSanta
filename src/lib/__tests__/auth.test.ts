import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "../auth";

describe("encryptSecret / decryptSecret", () => {
  it("round-trips a token cleanly", () => {
    const token = "test-admin-token-1234567890";
    const encrypted = encryptSecret(token);
    expect(encrypted).not.toContain(token);
    expect(decryptSecret(encrypted)).toBe(token);
  });

  it("produces unique ciphertexts for the same plaintext (random IV)", () => {
    const a = encryptSecret("same-secret");
    const b = encryptSecret("same-secret");
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe("same-secret");
    expect(decryptSecret(b)).toBe("same-secret");
  });

  it("returns null on tampered or malformed ciphertext", () => {
    const encrypted = encryptSecret("secret-value");
    const tampered = `${encrypted.slice(0, -2)}AA`;
    expect(decryptSecret(tampered)).toBeNull();
    expect(decryptSecret("invalid")).toBeNull();
    expect(decryptSecret(null)).toBeNull();
  });
});
