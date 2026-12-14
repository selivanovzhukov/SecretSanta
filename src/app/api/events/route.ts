import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { db, ensureDbInitialized } from "@/db";
import { events, participants } from "@/db/schema";
import {
  encryptSecret,
  generateAdminToken,
  generateSlug,
  hashAdminToken,
} from "@/lib/auth";
import { jsonError } from "@/lib/api-helpers";
import {
  buildEventCreatedTelegramPayload,
  getPublicAppBaseUrl,
  sendTelegramMessage,
  verifyTelegramInitData,
} from "@/lib/telegram";

export async function POST(request: Request) {
  try {
    await ensureDbInitialized();
    const body = await request.json();

    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 100) {
      return jsonError("Вкажіть коректну назву події (до 100 символів)");
    }

    const description =
      typeof body.description === "string"
        ? body.description.trim().slice(0, 1000)
        : "";
    const budget =
      typeof body.budget === "string" ? body.budget.trim().slice(0, 100) : "";
    const eventDate =
      typeof body.eventDate === "string"
        ? body.eventDate.trim().slice(0, 100)
        : "";
    const location =
      typeof body.location === "string"
        ? body.location.trim().slice(0, 120)
        : "";
    const allowSelfRegister =
      typeof body.allowSelfRegister === "boolean"
        ? body.allowSelfRegister
        : true;
    const enableWishlist =
      typeof body.enableWishlist === "boolean" ? body.enableWishlist : true;
    const enableChat =
      typeof body.enableChat === "boolean" ? body.enableChat : true;
    const organizerName =
      typeof body.organizerName === "string"
        ? body.organizerName.trim().slice(0, 60)
        : "";

    // Optional Telegram Mini App creator identification
    let creatorTelegramUserId: string | null = null;
    const initData =
      typeof body.initData === "string" ? body.initData.trim() : "";
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (initData && botToken) {
      const verified = verifyTelegramInitData(initData, botToken);
      if (verified) {
        creatorTelegramUserId = String(verified.user.id);
      }
    }

    const eventId = crypto.randomUUID();
    const slug = generateSlug(title);
    const adminToken = generateAdminToken();
    const adminTokenHash = hashAdminToken(adminToken);
    const adminTokenEnc = creatorTelegramUserId
      ? encryptSecret(adminToken)
      : null;
    const now = Date.now();

    await db.insert(events).values({
      id: eventId,
      slug,
      title,
      description,
      budget,
      eventDate,
      location,
      allowSelfRegister,
      enableWishlist,
      enableChat,
      status: "OPEN",
      adminTokenHash,
      adminTokenEnc,
      creatorTelegramUserId,
      createdAt: now,
    });

    let organizerParticipantId: string | null = null;
    if (organizerName) {
      organizerParticipantId = crypto.randomUUID();
      await db.insert(participants).values({
        id: organizerParticipantId,
        eventId,
        name: organizerName,
        pinHash: null,
        wishlist: "",
        telegramUserId: creatorTelegramUserId,
        createdAt: now,
      });
    }

    // Notify creator in Telegram bot chat with event & admin links
    let telegramNotified = false;
    if (creatorTelegramUserId) {
      const reqOrigin = new URL(request.url).origin;
      const baseUrl = getPublicAppBaseUrl(reqOrigin);
      const payload = buildEventCreatedTelegramPayload({
        title,
        slug,
        budget,
        eventDate,
        adminToken,
        baseUrl,
      });
      const sendRes = await sendTelegramMessage({
        chatId: creatorTelegramUserId,
        text: payload.text,
        inlineKeyboard: payload.inlineKeyboard,
      });
      telegramNotified = sendRes.ok;
    }

    return NextResponse.json(
      { slug, adminToken, organizerParticipantId, telegramNotified },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/events error:", err);
    return jsonError("Не вдалося створити подію", 500);
  }
}
