import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { participants } from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { getAuthenticatedParticipantId } from "@/lib/auth";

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

    await db
      .update(participants)
      .set({ wishlist })
      .where(
        and(
          eq(participants.id, participantId),
          eq(participants.eventId, event.id)
        )
      );

    return NextResponse.json({ ok: true, wishlist });
  } catch (err) {
    console.error("PATCH /api/events/[slug]/me/wishlist error:", err);
    return jsonError("Не вдалося зберегти вішліст", 500);
  }
}
