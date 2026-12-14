import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  getSessionCookieOptions,
  signSessionToken,
  verifySessionToken,
} from "../auth";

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

describe("session tokens and cookie options", () => {
  it("preserves authMethod in signed session tokens", () => {
    const pinToken = signSessionToken("event-1", "p-1", "pin");
    const tgToken = signSessionToken("event-1", "p-2", "telegram");

    expect(verifySessionToken(pinToken, "event-1")).toMatchObject({
      slug: "event-1",
      participantId: "p-1",
      authMethod: "pin",
    });
    expect(verifySessionToken(tgToken, "event-1")).toMatchObject({
      slug: "event-1",
      participantId: "p-2",
      authMethod: "telegram",
    });
    expect(verifySessionToken(pinToken, "other-event")).toBeNull();
  });

  it("omits maxAge for non-persistent (PIN) session cookies", () => {
    const pinOpts = getSessionCookieOptions({ persistent: false });
    const tgOpts = getSessionCookieOptions({ persistent: true });

    expect("maxAge" in pinOpts).toBe(false);
    expect(tgOpts.maxAge).toBe(60 * 60 * 24 * 60);
  });
});
