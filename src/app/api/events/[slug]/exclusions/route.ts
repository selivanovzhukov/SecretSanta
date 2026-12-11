import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { exclusions } from "@/db/schema";
import { jsonError, requireAdmin } from "@/lib/api-helpers";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  if (auth.event.status !== "OPEN") {
    return jsonError("Змінювати виключення можна лише до жеребкування", 400);
  }

  try {
    const body = await request.json();
    const santaId = typeof body.santaId === "string" ? body.santaId : "";
    const recipientId = typeof body.recipientId === "string" ? body.recipientId : "";
    const mutual = Boolean(body.mutual);

    if (!santaId || !recipientId || santaId === recipientId) {
      return jsonError("Оберіть двох різних учасників");
    }

    const pairs = [{ santaId, recipientId }];
    if (mutual) {
      pairs.push({ santaId: recipientId, recipientId: santaId });
    }

    for (const pair of pairs) {
      const [existing] = await db
        .select({ id: exclusions.id })
        .from(exclusions)
        .where(
          and(
            eq(exclusions.eventId, auth.event.id),
            eq(exclusions.santaId, pair.santaId),
            eq(exclusions.recipientId, pair.recipientId)
          )
        );
      if (!existing) {
        await db.insert(exclusions).values({
          id: crypto.randomUUID(),
          eventId: auth.event.id,
          santaId: pair.santaId,
          recipientId: pair.recipientId,
        });
      }
    }

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/events/[slug]/exclusions error:", err);
    return jsonError("Не вдалося додати виключення", 500);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await requireAdmin(request, slug);
  if ("error" in auth) return auth.error;

  if (auth.event.status !== "OPEN") {
    return jsonError("Змінювати виключення можна лише до жеребкування", 400);
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return jsonError("Не вказано id виключення");
  }

  await db
    .delete(exclusions)
    .where(and(eq(exclusions.id, id), eq(exclusions.eventId, auth.event.id)));

  return NextResponse.json({ ok: true });
}
