import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, participants } from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { getAuthenticatedSession } from "@/lib/auth";
import {
  getParticipantWishlistItems,
  type WishlistItemDto,
} from "@/lib/wishlist";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) {
    return jsonError("Подію не знайдено", 404);
  }

  const session = await getAuthenticatedSession(slug);
  if (!session) {
    return jsonError("Необхідно увійти", 401);
  }
  const participantId = session.participantId;

  const [me] = await db
    .select({
      id: participants.id,
      name: participants.name,
      wishlist: participants.wishlist,
      telegramUserId: participants.telegramUserId,
    })
    .from(participants)
    .where(
      and(
        eq(participants.id, participantId),
        eq(participants.eventId, event.id)
      )
    );

  if (!me) {
    return jsonError("Учасника не знайдено", 401);
  }

  const myWishlistItems = event.enableWishlist
    ? await getParticipantWishlistItems(me.id)
    : [];

  let recipient: {
    id: string;
    name: string;
    wishlist: string;
    wishlistItems: WishlistItemDto[];
  } | null = null;

  if (event.status === "DRAWN" || event.status === "COMPLETED") {
    const [assignment] = await db
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.eventId, event.id),
          eq(assignments.santaId, me.id)
        )
      );

    if (assignment) {
      const [target] = await db
        .select({
          id: participants.id,
          name: participants.name,
          wishlist: participants.wishlist,
        })
        .from(participants)
        .where(eq(participants.id, assignment.recipientId));

      if (target) {
        const recipientItems = event.enableWishlist
          ? await getParticipantWishlistItems(target.id)
          : [];
        recipient = {
          ...target,
          wishlistItems: recipientItems,
        };
      }
    }
  }

  return NextResponse.json({
    me: {
      id: me.id,
      name: me.name,
      wishlist: me.wishlist,
      hasTelegram: Boolean(me.telegramUserId),
      wishlistItems: myWishlistItems,
    },
    recipient,
    authMethod: session.authMethod,
  });
}
