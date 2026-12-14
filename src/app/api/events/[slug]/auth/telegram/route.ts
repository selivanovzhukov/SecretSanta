import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { participants } from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import {
  getSessionCookieName,
  getSessionCookieOptions,
  signSessionToken,
  verifyPin,
} from "@/lib/auth";
import {
  formatTelegramDisplayName,
  verifyTelegramInitData,
} from "@/lib/telegram";

function withSessionCookie(slug: string, participantId: string, body: object) {
  const token = signSessionToken(slug, participantId, "telegram");
  const response = NextResponse.json(body);
  response.cookies.set(
    getSessionCookieName(slug),
    token,
    getSessionCookieOptions({ persistent: true })
  );
  return response;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) {
    return jsonError("Подію не знайдено", 404);
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return jsonError("Авторизація через Telegram не налаштована на сервері", 503);
  }

  try {
    const body = await request.json();
    const initData = typeof body.initData === "string" ? body.initData : "";
    const verified = verifyTelegramInitData(initData, botToken);
    if (!verified) {
      return jsonError("Недійсні дані Telegram авторизації", 401);
    }

    const tgUserId = String(verified.user.id);
    const displayName = formatTelegramDisplayName(verified.user);
    const probeOnly = body.probeOnly === true;
    const participantId =
      typeof body.participantId === "string" ? body.participantId.trim() : "";
    const registerName =
      typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";

    // Check if this Telegram user is already linked to a participant in this event
    const [existingLinked] = await db
      .select()
      .from(participants)
      .where(
        and(
          eq(participants.eventId, event.id),
          eq(participants.telegramUserId, tgUserId)
        )
      );

    if (existingLinked) {
      if (probeOnly) {
        return NextResponse.json({
          ok: true,
          matched: true,
          participantId: existingLinked.id,
          telegramUser: {
            id: tgUserId,
            displayName,
          },
        });
      }
      if (participantId && participantId !== existingLinked.id) {
        return jsonError(
          "Ваш Telegram-акаунт уже прив'язаний до іншого учасника цієї події",
          409
        );
      }
      return withSessionCookie(slug, existingLinked.id, {
        ok: true,
        matched: true,
        participantId: existingLinked.id,
      });
    }

    // Mode 1: Auto-login probe (no participantId and no name)
    if (!participantId && !registerName) {
      return NextResponse.json({
        ok: true,
        matched: false,
        telegramUser: {
          id: tgUserId,
          displayName,
        },
      });
    }

    // Mode 2: Claim existing participant in the list
    if (participantId) {
      const [target] = await db
        .select()
        .from(participants)
        .where(
          and(
            eq(participants.id, participantId),
            eq(participants.eventId, event.id)
          )
        );

      if (!target) {
        return jsonError("Учасника не знайдено", 404);
      }

      if (target.telegramUserId && target.telegramUserId !== tgUserId) {
        return jsonError("Цей учасник уже прив'язаний до іншого Telegram-акаунту", 403);
      }

      // If participant already has a PIN set, require PIN once to link Telegram safely
      if (target.pinHash) {
        const pin = typeof body.pin === "string" ? body.pin.trim() : "";
        if (!pin || !verifyPin(pin, target.pinHash)) {
          return jsonError(
            "Для прив'язки Telegram до цього профілю введіть ваш PIN-код",
            401
          );
        }
      }

      await db
        .update(participants)
        .set({ telegramUserId: tgUserId })
        .where(eq(participants.id, target.id));

      return withSessionCookie(slug, target.id, {
        ok: true,
        matched: true,
        participantId: target.id,
      });
    }

    // Mode 3: Self-register new participant via Telegram
    if (event.status !== "OPEN") {
      return jsonError("Жеребкування вже проведено, додавати учасників не можна", 400);
    }
    if (!event.allowSelfRegister) {
      return jsonError("Самостійна реєстрація вимкнена організатором", 403);
    }

    const [dup] = await db
      .select({ id: participants.id })
      .from(participants)
      .where(
        and(
          eq(participants.eventId, event.id),
          eq(participants.name, registerName)
        )
      );
    if (dup) {
      return jsonError("Учасник із таким ім'ям уже є у списку — оберіть його вище", 409);
    }

    const newId = crypto.randomUUID();
    await db.insert(participants).values({
      id: newId,
      eventId: event.id,
      name: registerName,
      pinHash: null,
      wishlist: "",
      telegramUserId: tgUserId,
      createdAt: Date.now(),
    });

    return withSessionCookie(slug, newId, {
      ok: true,
      matched: true,
      participantId: newId,
    });
  } catch (err) {
    console.error("POST /api/events/[slug]/auth/telegram error:", err);
    return jsonError("Помилка авторизації через Telegram", 500);
  }
}
