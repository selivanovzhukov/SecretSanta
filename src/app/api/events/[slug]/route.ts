import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments,
  eventWishlistItems,
  exclusions,
  participants,
} from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { verifyAdminToken } from "@/lib/auth";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) {
    return jsonError("Подію не знайдено", 404);
  }

  const rows = await db
    .select({
      id: participants.id,
      name: participants.name,
      pinHash: participants.pinHash,
      telegramUserId: participants.telegramUserId,
      wishlist: participants.wishlist,
    })
    .from(participants)
    .where(eq(participants.eventId, event.id))
    .orderBy(asc(participants.createdAt));

  const wishlistLinks = await db
    .select({ participantId: eventWishlistItems.participantId })
    .from(eventWishlistItems)
    .where(eq(eventWishlistItems.eventId, event.id));
  const participantsWithItems = new Set(
    wishlistLinks.map((l) => l.participantId)
  );

  const publicParticipants = rows.map((p) => ({
    id: p.id,
    name: p.name,
    hasPin: Boolean(p.pinHash),
    hasTelegram: Boolean(p.telegramUserId),
    hasWishlist:
      p.wishlist.trim().length > 0 || participantsWithItems.has(p.id),
  }));

  const adminToken = request.headers.get("x-admin-token");
  const isAdmin = verifyAdminToken(adminToken, event.adminTokenHash);

  let eventExclusions: { id: string; santaId: string; recipientId: string }[] = [];
  if (isAdmin) {
    eventExclusions = await db
      .select({
        id: exclusions.id,
        santaId: exclusions.santaId,
        recipientId: exclusions.recipientId,
      })
      .from(exclusions)
      .where(eq(exclusions.eventId, event.id));
  }

  let report:
    | {
        santaId: string;
        santaName: string;
        recipientId: string;
        recipientName: string;
      }[]
    | undefined;

  if (
    event.status === "COMPLETED" &&
    (isAdmin || event.showReportToParticipants)
  ) {
    const assignmentRows = await db
      .select({
        santaId: assignments.santaId,
        recipientId: assignments.recipientId,
      })
      .from(assignments)
      .where(eq(assignments.eventId, event.id));

    const nameById = new Map(rows.map((p) => [p.id, p.name]));
    report = assignmentRows
      .map((a) => ({
        santaId: a.santaId,
        santaName: nameById.get(a.santaId) || "?",
        recipientId: a.recipientId,
        recipientName: nameById.get(a.recipientId) || "?",
      }))
      .sort((a, b) => a.santaName.localeCompare(b.santaName, "uk"));
  }

  return NextResponse.json({
    event: {
      id: event.id,
      slug: event.slug,
      title: event.title,
      description: event.description,
      budget: event.budget,
      eventDate: event.eventDate,
      location: event.location,
      allowSelfRegister: event.allowSelfRegister,
      enableWishlist: event.enableWishlist,
      enableChat: event.enableChat,
      showReportToParticipants: event.showReportToParticipants,
      status: event.status,
      createdAt: event.createdAt,
    },
    participants: publicParticipants,
    ...(isAdmin ? { exclusions: eventExclusions } : {}),
    ...(report ? { report } : {}),
  });
}
