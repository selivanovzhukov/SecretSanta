import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  eventWishlistItems,
  participants,
  wishlistItems,
} from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { getAuthenticatedParticipantId } from "@/lib/auth";
import {
  fetchLinkPreview,
  formatPriceDisplay,
  normalizeProductUrl,
  parsePriceText,
} from "@/lib/link-preview";
import { getPublicAppBaseUrl } from "@/lib/telegram";
import {
  getParticipantWishlistItems,
  getUserGeneralWishlistItems,
  notifySantaAboutWishlistUpdate,
} from "@/lib/wishlist";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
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

  const items = await getParticipantWishlistItems(me.id);
  const attachedIds = new Set(items.map((i) => i.id));

  const generalItems = me.telegramUserId
    ? (await getUserGeneralWishlistItems(me.telegramUserId)).filter(
        (item) => !attachedIds.has(item.id)
      )
    : [];

  return NextResponse.json({ items, generalItems });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return jsonError("Подію не знайдено", 404);
  if (!event.enableWishlist) {
    return jsonError("Вішлісти вимкнені організатором для цієї події", 403);
  }
  if (event.status === "COMPLETED") {
    return jsonError("Подію вже завершено", 400);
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

  try {
    const body = await request.json();
    const now = Date.now();
    let itemId: string;

    // Mode 1: Attach an existing item from the user's General wishlist
    if (typeof body.itemId === "string" && body.itemId.trim()) {
      if (!me.telegramUserId) {
        return jsonError("Загальний вішліст доступний для Telegram-акаунтів", 403);
      }

      const [existingItem] = await db
        .select({ id: wishlistItems.id })
        .from(wishlistItems)
        .where(
          and(
            eq(wishlistItems.id, body.itemId.trim()),
            eq(wishlistItems.telegramUserId, me.telegramUserId)
          )
        );
      if (!existingItem) {
        return jsonError("Позицію не знайдено у вашому загальному вішлісті", 404);
      }
      itemId = existingItem.id;
    } else {
      // Mode 2: Create a new item (URL or text) and attach it
      const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
      const normalizedUrl = rawUrl ? normalizeProductUrl(rawUrl) : null;
      if (rawUrl && !normalizedUrl) {
        return jsonError("Некоректне посилання (потрібно http:// або https://)", 400);
      }

      const manualTitle =
        typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
      const manualPriceText =
        typeof body.priceText === "string" ? body.priceText.trim().slice(0, 60) : "";
      const comment =
        typeof body.comment === "string" ? body.comment.trim().slice(0, 500) : "";

      if (!normalizedUrl && !manualTitle) {
        return jsonError("Вкажіть посилання на товар або назву побажання", 400);
      }

      if (normalizedUrl && me.telegramUserId) {
        const [existing] = await db
          .select()
          .from(wishlistItems)
          .where(
            and(
              eq(wishlistItems.telegramUserId, me.telegramUserId),
              eq(wishlistItems.url, normalizedUrl)
            )
          )
          .limit(1);

        if (existing) {
          itemId = existing.id;
          if (comment && comment !== existing.comment) {
            await db
              .update(wishlistItems)
              .set({ comment, updatedAt: now })
              .where(eq(wishlistItems.id, existing.id));
          }
        } else {
          const preview = await fetchLinkPreview(normalizedUrl);
          const parsedManualPrice = manualPriceText
            ? parsePriceText(manualPriceText)
            : null;
          const priceAmount = parsedManualPrice?.amount ?? preview.priceAmount;
          const priceCurrency =
            parsedManualPrice?.currency ?? preview.priceCurrency;
          const priceText =
            manualPriceText ||
            formatPriceDisplay(priceAmount, priceCurrency, preview.priceText);

          itemId = crypto.randomBytes(8).toString("hex");
          await db.insert(wishlistItems).values({
            id: itemId,
            telegramUserId: me.telegramUserId,
            participantId: null,
            url: preview.url,
            title: manualTitle || preview.title,
            imageUrl: preview.imageUrl,
            priceAmount,
            priceCurrency,
            priceText,
            comment,
            createdAt: now,
            updatedAt: now,
          });
        }
      } else if (normalizedUrl) {
        const preview = await fetchLinkPreview(normalizedUrl);
        const parsedManualPrice = manualPriceText
          ? parsePriceText(manualPriceText)
          : null;
        const priceAmount = parsedManualPrice?.amount ?? preview.priceAmount;
        const priceCurrency =
          parsedManualPrice?.currency ?? preview.priceCurrency;
        const priceText =
          manualPriceText ||
          formatPriceDisplay(priceAmount, priceCurrency, preview.priceText);

        itemId = crypto.randomBytes(8).toString("hex");
        await db.insert(wishlistItems).values({
          id: itemId,
          telegramUserId: null,
          participantId: me.id,
          url: preview.url,
          title: manualTitle || preview.title,
          imageUrl: preview.imageUrl,
          priceAmount,
          priceCurrency,
          priceText,
          comment,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        const parsedManualPrice = manualPriceText
          ? parsePriceText(manualPriceText)
          : null;
        itemId = crypto.randomBytes(8).toString("hex");
        await db.insert(wishlistItems).values({
          id: itemId,
          telegramUserId: me.telegramUserId,
          participantId: me.telegramUserId ? null : me.id,
          url: null,
          title: manualTitle,
          imageUrl: null,
          priceAmount: parsedManualPrice?.amount ?? null,
          priceCurrency: parsedManualPrice?.currency ?? null,
          priceText: manualPriceText || null,
          comment,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    // Link item to this event if not already linked
    const [existingLink] = await db
      .select({ id: eventWishlistItems.id })
      .from(eventWishlistItems)
      .where(
        and(
          eq(eventWishlistItems.participantId, me.id),
          eq(eventWishlistItems.itemId, itemId)
        )
      );

    if (!existingLink) {
      await db.insert(eventWishlistItems).values({
        id: crypto.randomUUID(),
        eventId: event.id,
        participantId: me.id,
        itemId,
        createdAt: now,
      });

      const baseUrl = getPublicAppBaseUrl(new URL(request.url).origin);
      after(async () => {
        await notifySantaAboutWishlistUpdate({
          eventId: event.id,
          eventTitle: event.title,
          slug: event.slug,
          eventStatus: event.status,
          recipientParticipantId: me.id,
          baseUrl,
        });
      });
    }

    const items = await getParticipantWishlistItems(me.id);
    return NextResponse.json({ ok: true, items }, { status: 201 });
  } catch (err) {
    console.error("POST /api/events/[slug]/me/wishlist/items error:", err);
    return jsonError("Не вдалося додати позицію до вішліста", 500);
  }
}
