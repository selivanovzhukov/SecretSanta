import { and, desc, eq, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  events,
  eventWishlistItems,
  participants,
  wishlistItems,
} from "@/db/schema";
import {
  buildWishlistUpdatedTelegramPayload,
  isWithinNotificationCooldown,
  NOTIFICATION_COOLDOWN_MS,
  sendTelegramMessage,
} from "@/lib/telegram";

export interface WishlistItemDto {
  id: string;
  url: string | null;
  title: string;
  imageUrl: string | null;
  priceAmount: number | null;
  priceCurrency: string | null;
  priceText: string | null;
  comment: string;
  createdAt: number;
  updatedAt: number;
  attachedEventIds?: string[];
}

export interface ActiveWishlistEvent {
  eventId: string;
  slug: string;
  title: string;
  budget: string;
  status: "OPEN" | "DRAWN" | "COMPLETED";
  participantId: string;
}

export async function getActiveWishlistEventsForTelegramUser(
  tgUserId: string
): Promise<ActiveWishlistEvent[]> {
  const rows = await db
    .select({
      eventId: events.id,
      slug: events.slug,
      title: events.title,
      budget: events.budget,
      status: events.status,
      participantId: participants.id,
    })
    .from(participants)
    .innerJoin(events, eq(participants.eventId, events.id))
    .where(
      and(
        eq(participants.telegramUserId, tgUserId),
        eq(events.enableWishlist, true),
        ne(events.status, "COMPLETED")
      )
    )
    .orderBy(desc(events.createdAt))
    .limit(12);

  return rows;
}

export async function getParticipantWishlistItems(
  participantId: string
): Promise<WishlistItemDto[]> {
  const rows = await db
    .select({
      id: wishlistItems.id,
      url: wishlistItems.url,
      title: wishlistItems.title,
      imageUrl: wishlistItems.imageUrl,
      priceAmount: wishlistItems.priceAmount,
      priceCurrency: wishlistItems.priceCurrency,
      priceText: wishlistItems.priceText,
      comment: wishlistItems.comment,
      createdAt: wishlistItems.createdAt,
      updatedAt: wishlistItems.updatedAt,
    })
    .from(eventWishlistItems)
    .innerJoin(wishlistItems, eq(eventWishlistItems.itemId, wishlistItems.id))
    .where(eq(eventWishlistItems.participantId, participantId))
    .orderBy(desc(eventWishlistItems.createdAt));

  return rows;
}

export async function getUserGeneralWishlistItems(
  tgUserId: string
): Promise<WishlistItemDto[]> {
  const items = await db
    .select({
      id: wishlistItems.id,
      url: wishlistItems.url,
      title: wishlistItems.title,
      imageUrl: wishlistItems.imageUrl,
      priceAmount: wishlistItems.priceAmount,
      priceCurrency: wishlistItems.priceCurrency,
      priceText: wishlistItems.priceText,
      comment: wishlistItems.comment,
      createdAt: wishlistItems.createdAt,
      updatedAt: wishlistItems.updatedAt,
    })
    .from(wishlistItems)
    .where(eq(wishlistItems.telegramUserId, tgUserId))
    .orderBy(desc(wishlistItems.createdAt))
    .limit(100);

  if (items.length === 0) return [];

  const itemIds = items.map((i) => i.id);
  const links = await db
    .select({
      itemId: eventWishlistItems.itemId,
      eventId: eventWishlistItems.eventId,
    })
    .from(eventWishlistItems)
    .where(inArray(eventWishlistItems.itemId, itemIds));

  const byItem = new Map<string, string[]>();
  for (const link of links) {
    const arr = byItem.get(link.itemId) ?? [];
    arr.push(link.eventId);
    byItem.set(link.itemId, arr);
  }

  return items.map((item) => ({
    ...item,
    attachedEventIds: byItem.get(item.id) ?? [],
  }));
}

export async function notifySantaAboutWishlistUpdate(params: {
  eventId: string;
  eventTitle: string;
  slug: string;
  eventStatus: "OPEN" | "DRAWN" | "COMPLETED";
  recipientParticipantId: string;
  baseUrl: string;
}): Promise<void> {
  if (params.eventStatus !== "DRAWN") return;

  const [assignment] = await db
    .select({
      id: assignments.id,
      santaId: assignments.santaId,
      lastWishlistNotifiedAt: assignments.lastWishlistNotifiedAt,
    })
    .from(assignments)
    .where(
      and(
        eq(assignments.eventId, params.eventId),
        eq(assignments.recipientId, params.recipientParticipantId)
      )
    );

  const now = Date.now();
  if (
    !assignment ||
    isWithinNotificationCooldown(assignment.lastWishlistNotifiedAt, now)
  ) {
    return;
  }

  const [santa] = await db
    .select({ telegramUserId: participants.telegramUserId })
    .from(participants)
    .where(eq(participants.id, assignment.santaId));

  const santaChatId = santa?.telegramUserId;
  if (!santaChatId) return;

  const cutoff = now - NOTIFICATION_COOLDOWN_MS;
  const claimed = await db
    .update(assignments)
    .set({ lastWishlistNotifiedAt: now })
    .where(
      and(
        eq(assignments.id, assignment.id),
        or(
          isNull(assignments.lastWishlistNotifiedAt),
          lte(assignments.lastWishlistNotifiedAt, cutoff)
        )
      )
    )
    .returning({ id: assignments.id });

  if (claimed.length === 0) return;

  const payload = buildWishlistUpdatedTelegramPayload({
    eventTitle: params.eventTitle,
    slug: params.slug,
    baseUrl: params.baseUrl,
  });

  const res = await sendTelegramMessage({
    chatId: santaChatId,
    text: payload.text,
    inlineKeyboard: payload.inlineKeyboard,
  });
  if (!res.ok) {
    console.warn("Telegram wishlist notification failed:", res.error);
  }
}
