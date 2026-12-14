import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  events,
  exclusions,
  messages,
  participants,
} from "@/db/schema";
import { jsonError, requireAdmin } from "@/lib/api-helpers";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  try {
    const body = await request.json();
    const updates: Partial<typeof events.$inferInsert> = {};

    if (typeof body.title === "string") {
      const trimmed = body.title.trim();
      if (!trimmed || trimmed.length > 100) {
        return jsonError("Некоректна назва події");
      }
      updates.title = trimmed;
    }
    if (typeof body.description === "string") {
      updates.description = body.description.trim().slice(0, 1000);
    }
    if (typeof body.budget === "string") {
      updates.budget = body.budget.trim().slice(0, 100);
    }
    if (typeof body.eventDate === "string") {
      updates.eventDate = body.eventDate.trim().slice(0, 100);
    }
    if (typeof body.location === "string") {
      updates.location = body.location.trim().slice(0, 120);
    }
    if (typeof body.allowSelfRegister === "boolean") {
      updates.allowSelfRegister = body.allowSelfRegister;
    }
    if (typeof body.enableWishlist === "boolean") {
      updates.enableWishlist = body.enableWishlist;
    }
    if (typeof body.enableChat === "boolean") {
      updates.enableChat = body.enableChat;
    }
    if (typeof body.showReportToParticipants === "boolean") {
      updates.showReportToParticipants = body.showReportToParticipants;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(events).set(updates).where(eq(events.id, auth.event.id));
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/events/[slug]/admin error:", err);
    return jsonError("Не вдалося оновити подію", 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  try {
    await db.transaction(async (tx) => {
      await tx.delete(messages).where(eq(messages.eventId, auth.event.id));
      await tx.delete(assignments).where(eq(assignments.eventId, auth.event.id));
      await tx.delete(exclusions).where(eq(exclusions.eventId, auth.event.id));
      await tx
        .delete(participants)
        .where(eq(participants.eventId, auth.event.id));
      await tx.delete(events).where(eq(events.id, auth.event.id));
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/events/[slug]/admin error:", err);
    return jsonError("Не вдалося видалити подію", 500);
  }
}
