import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { participants } from "@/db/schema";
import { jsonError, requireAdmin } from "@/lib/api-helpers";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string; participantId: string }> }
) {
  const { slug, participantId } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  if (auth.event.status !== "OPEN") {
    return jsonError("Не можна видаляти учасників після жеребкування", 400);
  }

  await db
    .delete(participants)
    .where(
      and(
        eq(participants.id, participantId),
        eq(participants.eventId, auth.event.id)
      )
    );

  return NextResponse.json({ ok: true });
}
