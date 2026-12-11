import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, ensureDbInitialized } from "@/db";
import { events } from "@/db/schema";
import { verifyAdminToken } from "./auth";

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function getEventBySlug(slug: string) {
  await ensureDbInitialized();
  const [event] = await db.select().from(events).where(eq(events.slug, slug));
  return event ?? null;
}

export async function requireAdmin(request: Request, slug: string) {
  const event = await getEventBySlug(slug);
  if (!event) {
    return { error: jsonError("Подію не знайдено", 404) };
  }

  const headerToken = request.headers.get("x-admin-token");
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("token");
  const token = headerToken || queryToken;

  if (!verifyAdminToken(token, event.adminTokenHash)) {
    return { error: jsonError("Недійсний токен організатора", 401) };
  }

  return { event };
}

export function validatePinFormat(pin: unknown): string | null {
  if (typeof pin !== "string") return null;
  const trimmed = pin.trim();
  if (trimmed.length < 4 || trimmed.length > 8) return null;
  return trimmed;
}
