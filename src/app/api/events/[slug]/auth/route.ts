import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { participants } from "@/db/schema";
import { getEventBySlug, jsonError, validatePinFormat } from "@/lib/api-helpers";
import {
  getSessionCookieName,
  getSessionCookieOptions,
  hashPin,
  signSessionToken,
  verifyPin,
} from "@/lib/auth";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) {
    return jsonError("Подію не знайдено", 404);
  }

  try {
    const body = await request.json();
    const participantId =
      typeof body.participantId === "string" ? body.participantId : "";
    const pin = validatePinFormat(body.pin);

    if (!participantId || !pin) {
      return jsonError("Оберіть учасника та введіть PIN-код (4–8 символів)");
    }

    const [participant] = await db
      .select()
      .from(participants)
      .where(
        and(
          eq(participants.id, participantId),
          eq(participants.eventId, event.id)
        )
      );

    if (!participant) {
      return jsonError("Учасника не знайдено", 404);
    }

    if (!participant.pinHash) {
      if (participant.telegramUserId) {
        return jsonError(
          "Цей профіль прив'язаний до Telegram. Увійдіть через Telegram Mini App.",
          403
        );
      }
      // First-time claim: set PIN
      const newHash = hashPin(pin);
      await db
        .update(participants)
        .set({ pinHash: newHash })
        .where(eq(participants.id, participant.id));
    } else {
      // Existing PIN: verify
      if (!verifyPin(pin, participant.pinHash)) {
        return jsonError("Невірний PIN-код", 401);
      }
    }

    const token = signSessionToken(slug, participant.id, "pin");
    const response = NextResponse.json({ ok: true });
    response.cookies.set(
      getSessionCookieName(slug),
      token,
      getSessionCookieOptions({ persistent: false })
    );
    return response;
  } catch (err) {
    console.error("POST /api/events/[slug]/auth error:", err);
    return jsonError("Помилка входу", 500);
  }
}
