import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDbInitialized } from "@/db";
import { eventWishlistItems, wishlistItems } from "@/db/schema";
import { jsonError } from "@/lib/api-helpers";
import { parsePriceText } from "@/lib/link-preview";
import { getPublicAppBaseUrl, verifyTelegramInitData } from "@/lib/telegram";
import {
  getActiveWishlistEventsForTelegramUser,
  notifySantaAboutWishlistUpdate,
} from "@/lib/wishlist";

function getVerifiedTgUserId(request: Request, bodyInitData?: unknown): string | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;

  const initData =
    (typeof bodyInitData === "string" && bodyInitData) ||
    request.headers.get("x-telegram-init-data") ||
    "";
  if (!initData) return null;

  const verified = verifyTelegramInitData(initData, botToken);
  return verified ? String(verified.user.id) : null;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    return jsonError("Telegram інтеграція не налаштована", 503);
  }

  try {
    await ensureDbInitialized();
    const { itemId } = await context.params;
    const body = await request.json();
    const tgUserId = getVerifiedTgUserId(request, body.initData);
    if (!tgUserId) {
      return jsonError("Недійсні дані Telegram авторизації", 401);
    }

    const [item] = await db
      .select()
      .from(wishlistItems)
      .where(
        and(
          eq(wishlistItems.id, itemId),
          eq(wishlistItems.telegramUserId, tgUserId)
        )
      );

    if (!item) {
      return jsonError("Позицію не знайдено", 404);
    }

    // Toggle attachment to an active event
    if (typeof body.toggleEventId === "string" && body.toggleEventId.trim()) {
      const activeEvents = await getActiveWishlistEventsForTelegramUser(tgUserId);
      const target = activeEvents.find((e) => e.eventId === body.toggleEventId);
      if (!target) {
        return jsonError("Подію не знайдено або вона вже завершена", 404);
      }

      const [existingLink] = await db
        .select({ id: eventWishlistItems.id })
        .from(eventWishlistItems)
        .where(
          and(
            eq(eventWishlistItems.participantId, target.participantId),
            eq(eventWishlistItems.itemId, item.id)
          )
        );

      let attached: boolean;
      if (existingLink) {
        await db
          .delete(eventWishlistItems)
          .where(eq(eventWishlistItems.id, existingLink.id));
        attached = false;
      } else {
        await db.insert(eventWishlistItems).values({
          id: crypto.randomUUID(),
          eventId: target.eventId,
          participantId: target.participantId,
          itemId: item.id,
          createdAt: Date.now(),
        });
        attached = true;

        const baseUrl = getPublicAppBaseUrl(new URL(request.url).origin);
        after(async () => {
          await notifySantaAboutWishlistUpdate({
            eventId: target.eventId,
            eventTitle: target.title,
            slug: target.slug,
            eventStatus: target.status,
            recipientParticipantId: target.participantId,
            baseUrl,
          });
        });
      }

      return NextResponse.json({ ok: true, attached, eventId: target.eventId });
    }

    // Update item metadata
    const updates: Partial<typeof wishlistItems.$inferInsert> = {
      updatedAt: Date.now(),
    };

    if (typeof body.title === "string") {
      const trimmed = body.title.trim().slice(0, 180);
      if (!trimmed) {
        return jsonError("Назва не може бути порожньою", 400);
      }
      updates.title = trimmed;
    }

    if (typeof body.comment === "string") {
      updates.comment = body.comment.trim().slice(0, 500);
    }

    if (typeof body.priceText === "string") {
      const trimmedPrice = body.priceText.trim().slice(0, 60);
      if (!trimmedPrice) {
        updates.priceText = null;
        updates.priceAmount = null;
        updates.priceCurrency = null;
      } else {
        const parsed = parsePriceText(trimmedPrice);
        updates.priceText = trimmedPrice;
        updates.priceAmount = parsed?.amount ?? null;
        updates.priceCurrency = parsed?.currency ?? null;
      }
    }

    await db
      .update(wishlistItems)
      .set(updates)
      .where(eq(wishlistItems.id, item.id));

    const [updated] = await db
      .select()
      .from(wishlistItems)
      .where(eq(wishlistItems.id, item.id));

    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    console.error("PATCH /api/wishlist/[itemId] error:", err);
    return jsonError("Не вдалося оновити позицію", 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    return jsonError("Telegram інтеграція не налаштована", 503);
  }

  try {
    await ensureDbInitialized();
    const { itemId } = await context.params;
    const tgUserId = getVerifiedTgUserId(request);
    if (!tgUserId) {
      return jsonError("Недійсні дані Telegram авторизації", 401);
    }

    const deleted = await db
      .delete(wishlistItems)
      .where(
        and(
          eq(wishlistItems.id, itemId),
          eq(wishlistItems.telegramUserId, tgUserId)
        )
      )
      .returning({ id: wishlistItems.id });

    if (deleted.length === 0) {
      return jsonError("Позицію не знайдено", 404);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/wishlist/[itemId] error:", err);
    return jsonError("Не вдалося видалити позицію", 500);
  }
}
