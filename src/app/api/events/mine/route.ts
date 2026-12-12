import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDbInitialized } from "@/db";
import { events, participants } from "@/db/schema";
import { decryptSecret } from "@/lib/auth";
import { jsonError } from "@/lib/api-helpers";
import { verifyTelegramInitData } from "@/lib/telegram";

export async function POST(request: Request) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return jsonError("Telegram інтеграція не налаштована", 503);
  }

  try {
    await ensureDbInitialized();
    const body = await request.json();
    const initData = typeof body.initData === "string" ? body.initData : "";
    const verified = verifyTelegramInitData(initData, botToken);
    if (!verified) {
      return jsonError("Недійсні дані Telegram авторизації", 401);
    }

    const tgUserId = String(verified.user.id);

    const createdRows = await db
      .select({
        id: events.id,
        slug: events.slug,
        title: events.title,
        status: events.status,
        budget: events.budget,
        eventDate: events.eventDate,
        adminTokenEnc: events.adminTokenEnc,
        createdAt: events.createdAt,
      })
      .from(events)
      .where(eq(events.creatorTelegramUserId, tgUserId))
      .orderBy(desc(events.createdAt))
      .limit(30);

    const createdEvents = createdRows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      status: row.status,
      budget: row.budget,
      eventDate: row.eventDate,
      createdAt: row.createdAt,
      adminToken: decryptSecret(row.adminTokenEnc),
    }));

    const participatingRows = await db
      .select({
        id: events.id,
        slug: events.slug,
        title: events.title,
        status: events.status,
        budget: events.budget,
        eventDate: events.eventDate,
        participantName: participants.name,
        createdAt: events.createdAt,
      })
      .from(participants)
      .innerJoin(events, eq(participants.eventId, events.id))
      .where(eq(participants.telegramUserId, tgUserId))
      .orderBy(desc(events.createdAt))
      .limit(30);

    return NextResponse.json({
      createdEvents,
      participatingEvents: participatingRows,
    });
  } catch (err) {
    console.error("POST /api/events/mine error:", err);
    return jsonError("Не вдалося завантажити список подій", 500);
  }
}
