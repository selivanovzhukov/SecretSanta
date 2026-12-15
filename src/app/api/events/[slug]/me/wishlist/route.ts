import { after, NextResponse } from "next/server";
import { and, eq, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { assignments, participants } from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { getAuthenticatedParticipantId } from "@/lib/auth";
import {
  buildWishlistUpdatedTelegramPayload,
  getPublicAppBaseUrl,
  isWithinNotificationCooldown,
  NOTIFICATION_COOLDOWN_MS,
  sendTelegramMessage,
} from "@/lib/telegram";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) {
    return jsonError("Подію не знайдено", 404);
  }
  if (!event.enableWishlist) {
    return jsonError("Вішлісти вимкнені організатором для цієї події", 403);
  }

  const participantId = await getAuthenticatedParticipantId(slug);
  if (!participantId) {
    return jsonError("Необхідно увійти", 401);
  }

  try {
    const body = await request.json();
    const wishlist =
      typeof body.wishlist === "string" ? body.wishlist.trim().slice(0, 2000) : "";

    const [current] = await db
      .select({ wishlist: participants.wishlist })
      .from(participants)
      .where(
        and(
          eq(participants.id, participantId),
          eq(participants.eventId, event.id)
        )
      );

    await db
      .update(participants)
      .set({ wishlist })
      .where(
        and(
          eq(participants.id, participantId),
          eq(participants.eventId, event.id)
        )
      );

    const previousWishlist = current?.wishlist ?? "";
    if (
      event.status === "DRAWN" &&
      wishlist.length > 0 &&
      wishlist !== previousWishlist
    ) {
      const [assignment] = await db
        .select({
          id: assignments.id,
          santaId: assignments.santaId,
          lastWishlistNotifiedAt: assignments.lastWishlistNotifiedAt,
        })
        .from(assignments)
        .where(
          and(
            eq(assignments.eventId, event.id),
            eq(assignments.recipientId, participantId)
          )
        );

      const now = Date.now();
      if (
        assignment &&
        !isWithinNotificationCooldown(assignment.lastWishlistNotifiedAt, now)
      ) {
        const [santa] = await db
          .select({ telegramUserId: participants.telegramUserId })
          .from(participants)
          .where(eq(participants.id, assignment.santaId));

        const santaChatId = santa?.telegramUserId;
        if (santaChatId) {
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

          if (claimed.length > 0) {
            const baseUrl = getPublicAppBaseUrl(new URL(request.url).origin);
            const payload = buildWishlistUpdatedTelegramPayload({
              eventTitle: event.title,
              slug: event.slug,
              baseUrl,
            });

            after(async () => {
              const res = await sendTelegramMessage({
                chatId: santaChatId,
                text: payload.text,
                inlineKeyboard: payload.inlineKeyboard,
              });
              if (!res.ok) {
                console.warn(
                  "Telegram wishlist notification failed:",
                  res.error
                );
              }
            });
          }
        }
      }
    }

    return NextResponse.json({ ok: true, wishlist });
  } catch (err) {
    console.error("PATCH /api/events/[slug]/me/wishlist error:", err);
    return jsonError("Не вдалося зберегти вішліст", 500);
  }
}
