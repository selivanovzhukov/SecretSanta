import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, ensureDbInitialized } from "@/db";
import { eventWishlistItems, wishlistItems } from "@/db/schema";
import { jsonError } from "@/lib/api-helpers";
import {
  fetchLinkPreview,
  formatPriceDisplay,
  normalizeProductUrl,
  parsePriceText,
} from "@/lib/link-preview";
import { getPublicAppBaseUrl, verifyTelegramInitData } from "@/lib/telegram";
import {
  getActiveWishlistEventsForTelegramUser,
  getUserGeneralWishlistItems,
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

export async function GET(request: Request) {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    return jsonError("Telegram інтеграція не налаштована", 503);
  }

  const tgUserId = getVerifiedTgUserId(request);
  if (!tgUserId) {
    return jsonError("Недійсні дані Telegram авторизації", 401);
  }

  try {
    await ensureDbInitialized();
    const [items, activeEvents] = await Promise.all([
      getUserGeneralWishlistItems(tgUserId),
      getActiveWishlistEventsForTelegramUser(tgUserId),
    ]);

    return NextResponse.json({ items, activeEvents });
  } catch (err) {
    console.error("GET /api/wishlist error:", err);
    return jsonError("Не вдалося завантажити вішліст", 500);
  }
}

export async function POST(request: Request) {
  if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) {
    return jsonError("Telegram інтеграція не налаштована", 503);
  }

  try {
    await ensureDbInitialized();
    const body = await request.json();
    const tgUserId = getVerifiedTgUserId(request, body.initData);
    if (!tgUserId) {
      return jsonError("Недійсні дані Telegram авторизації", 401);
    }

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

    const now = Date.now();
    let itemId: string;

    if (normalizedUrl) {
      const [existing] = await db
        .select()
        .from(wishlistItems)
        .where(
          and(
            eq(wishlistItems.telegramUserId, tgUserId),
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
          telegramUserId: tgUserId,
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
    } else {
      const parsedManualPrice = manualPriceText
        ? parsePriceText(manualPriceText)
        : null;
      itemId = crypto.randomBytes(8).toString("hex");
      await db.insert(wishlistItems).values({
        id: itemId,
        telegramUserId: tgUserId,
        participantId: null,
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

    const attachEventIds: string[] = Array.isArray(body.attachEventIds)
      ? body.attachEventIds.filter((v: unknown): v is string => typeof v === "string")
      : [];

    if (attachEventIds.length > 0) {
      const activeEvents = await getActiveWishlistEventsForTelegramUser(tgUserId);
      const activeById = new Map(activeEvents.map((e) => [e.eventId, e]));
      const baseUrl = getPublicAppBaseUrl(new URL(request.url).origin);

      for (const evId of attachEventIds) {
        const target = activeById.get(evId);
        if (!target) continue;

        const [existingLink] = await db
          .select({ id: eventWishlistItems.id })
          .from(eventWishlistItems)
          .where(
            and(
              eq(eventWishlistItems.participantId, target.participantId),
              eq(eventWishlistItems.itemId, itemId)
            )
          );

        if (!existingLink) {
          await db.insert(eventWishlistItems).values({
            id: crypto.randomUUID(),
            eventId: target.eventId,
            participantId: target.participantId,
            itemId,
            createdAt: now,
          });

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
      }
    }

    const items = await getUserGeneralWishlistItems(tgUserId);
    const createdItem = items.find((i) => i.id === itemId) ?? null;

    return NextResponse.json({ item: createdItem, items }, { status: 201 });
  } catch (err) {
    console.error("POST /api/wishlist error:", err);
    return jsonError("Не вдалося додати позицію до вішліста", 500);
  }
}
