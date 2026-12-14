import crypto from "node:crypto";
import { cookies } from "next/headers";

const DEV_FALLBACK_SECRET = "secret-santa-dev-local-hmac-key-change-me";

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET environment variable must be set in production");
  }
  return DEV_FALLBACK_SECRET;
}

export type SessionAuthMethod = "pin" | "telegram";

export function getSessionCookieName(slug: string): string {
  return `ss_session_${slug}`;
}

export function getSessionCookieOptions(options?: { persistent?: boolean }) {
  const isProd = process.env.NODE_ENV === "production";
  const persistent = options?.persistent ?? true;
  return {
    httpOnly: true,
    sameSite: (isProd ? "none" : "lax") as "none" | "lax",
    secure: isProd,
    path: "/",
    ...(persistent ? { maxAge: 60 * 60 * 24 * 60 } : {}),
  };
}

export function generateSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9а-яіїєґ]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const rand = crypto.randomBytes(3).toString("hex");
  return base && /^[a-z0-9-]+$/.test(base) ? `${base}-${rand}` : `santa-${rand}`;
}

export function generateAdminToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function hashAdminToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function verifyAdminToken(token: string | null, expectedHash: string): boolean {
  if (!token) return false;
  const actualHash = hashAdminToken(token);
  const a = Buffer.from(actualHash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getEncryptionKey(): Buffer {
  return crypto.createHash("sha256").update(getSessionSecret()).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  const parts = ciphertext.split(".");
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const data = Buffer.from(dataB64, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPin(pin: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  slug: string;
  participantId: string;
  authMethod?: SessionAuthMethod;
  exp: number;
}

export function signSessionToken(
  slug: string,
  participantId: string,
  authMethod: SessionAuthMethod = "pin"
): string {
  const payload: SessionPayload = {
    slug,
    participantId,
    authMethod,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 60, // 60 days
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  expectedSlug: string
): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (payload.slug !== expectedSlug) return null;
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function getAuthenticatedSession(
  slug: string
): Promise<{ participantId: string; authMethod: SessionAuthMethod } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(getSessionCookieName(slug))?.value;
  if (!token) return null;
  const payload = verifySessionToken(token, slug);
  if (!payload) return null;
  return {
    participantId: payload.participantId,
    authMethod: payload.authMethod ?? "pin",
  };
}

export async function getAuthenticatedParticipantId(
  slug: string
): Promise<string | null> {
  const session = await getAuthenticatedSession(slug);
  return session?.participantId ?? null;
}
