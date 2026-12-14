import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { assignments, events, exclusions, messages, participants } from "@/db/schema";
import { jsonError, requireAdmin } from "@/lib/api-helpers";
import { generateDraw } from "@/lib/draw";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  if (auth.event.status === "COMPLETED") {
    return jsonError("Подію вже завершено, провести жеребкування неможливо.", 400);
  }
  if (auth.event.status === "DRAWN") {
    return jsonError("Жеребкування вже проведено. Спочатку скиньте поточні результати.", 400);
  }

  const participantRows = await db
    .select({ id: participants.id })
    .from(participants)
    .where(eq(participants.eventId, auth.event.id));

  const exclusionRows = await db
    .select({
      santaId: exclusions.santaId,
      recipientId: exclusions.recipientId,
    })
    .from(exclusions)
    .where(eq(exclusions.eventId, auth.event.id));

  const result = generateDraw(
    participantRows.map((p) => p.id),
    exclusionRows
  );

  if (!result.ok) {
    return jsonError(result.error, 400);
  }

  await db.transaction(async (tx) => {
    await tx.delete(assignments).where(eq(assignments.eventId, auth.event.id));
    for (const pair of result.assignments) {
      await tx.insert(assignments).values({
        id: crypto.randomUUID(),
        eventId: auth.event.id,
        santaId: pair.santaId,
        recipientId: pair.recipientId,
      });
    }
    await tx
      .update(events)
      .set({ status: "DRAWN" })
      .where(eq(events.id, auth.event.id));
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  if (auth.event.status === "COMPLETED") {
    return jsonError("Не можна скинути результати завершеної події.", 400);
  }

  await db.transaction(async (tx) => {
    await tx.delete(messages).where(eq(messages.eventId, auth.event.id));
    await tx.delete(assignments).where(eq(assignments.eventId, auth.event.id));
    await tx
      .update(events)
      .set({ status: "OPEN" })
      .where(eq(events.id, auth.event.id));
  });

  return NextResponse.json({ ok: true });
}
