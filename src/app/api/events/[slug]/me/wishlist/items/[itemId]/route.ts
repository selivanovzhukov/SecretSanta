import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  eventWishlistItems,
  participants,
  wishlistItems,
} from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { getAuthenticatedParticipantId } from "@/lib/auth";
import { parsePriceText } from "@/lib/link-preview";
import { getParticipantWishlistItems } from "@/lib/wishlist";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string; itemId: string }> }
) {
  const { slug, itemId } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return jsonError("Подію не знайдено", 404);
  if (!event.enableWishlist) {
    return jsonError("Вішлісти вимкнені організатором для цієї події", 403);
  }

  const participantId = await getAuthenticatedParticipantId(slug);
  if (!participantId) return jsonError("Необхідно увійти", 401);

  const [me] = await db
    .select({
      id: participants.id,
      telegramUserId: participants.telegramUserId,
    })
    .from(participants)
    .where(
      and(
        eq(participants.id, participantId),
        eq(participants.eventId, event.id)
      )
    );
  if (!me) return jsonError("Учасника не знайдено", 401);

  const [item] = await db
    .select()
    .from(wishlistItems)
    .where(eq(wishlistItems.id, itemId));

  if (!item) return jsonError("Позицію не знайдено", 404);

  const isOwner =
    (me.telegramUserId && item.telegramUserId === me.telegramUserId) ||
    item.participantId === me.id;
  if (!isOwner) return jsonError("Немає доступу до цієї позиції", 403);

  try {
    const body = await request.json();
    const updates: Partial<typeof wishlistItems.$inferInsert> = {
      updatedAt: Date.now(),
    };

    if (typeof body.title === "string") {
      const trimmed = body.title.trim().slice(0, 180);
      if (!trimmed) return jsonError("Назва не може бути порожньою", 400);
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

    const items = await getParticipantWishlistItems(me.id);
    return NextResponse.json({ ok: true, items });
  } catch (err) {
    console.error("PATCH /api/events/[slug]/me/wishlist/items/[itemId] error:", err);
    return jsonError("Не вдалося оновити позицію", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ slug: string; itemId: string }> }
) {
  const { slug, itemId } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return jsonError("Подію не знайдено", 404);

  const participantId = await getAuthenticatedParticipantId(slug);
  if (!participantId) return jsonError("Необхідно увійти", 401);

  const [me] = await db
    .select({
      id: participants.id,
      telegramUserId: participants.telegramUserId,
    })
    .from(participants)
    .where(
      and(
        eq(participants.id, participantId),
        eq(participants.eventId, event.id)
      )
    );
  if (!me) return jsonError("Учасника не знайдено", 401);

  await db
    .delete(eventWishlistItems)
    .where(
      and(
        eq(eventWishlistItems.participantId, me.id),
        eq(eventWishlistItems.itemId, itemId)
      )
    );

  // If this was a PIN-only local item (no telegramUserId), clean up the orphan row
  await db
    .delete(wishlistItems)
    .where(
      and(
        eq(wishlistItems.id, itemId),
        eq(wishlistItems.participantId, me.id)
      )
    );

  const items = await getParticipantWishlistItems(me.id);
  return NextResponse.json({ ok: true, items });
}
