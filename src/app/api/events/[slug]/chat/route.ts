import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { and, asc, eq, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { assignments, messages, participants } from "@/db/schema";
import { getEventBySlug, jsonError } from "@/lib/api-helpers";
import { getAuthenticatedParticipantId } from "@/lib/auth";
import {
  buildChatNotificationTelegramPayload,
  getPublicAppBaseUrl,
  isWithinNotificationCooldown,
  NOTIFICATION_COOLDOWN_MS,
  sendTelegramMessage,
} from "@/lib/telegram";

type ChatThread = "as_santa" | "as_recipient";

async function resolveAssignment(
  eventId: string,
  participantId: string,
  thread: ChatThread
) {
  if (thread === "as_santa") {
    const [row] = await db
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.eventId, eventId),
          eq(assignments.santaId, participantId)
        )
      );
    return row ?? null;
  }

  const [row] = await db
    .select()
    .from(assignments)
    .where(
      and(
        eq(assignments.eventId, eventId),
        eq(assignments.recipientId, participantId)
      )
    );
  return row ?? null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return jsonError("Подію не знайдено", 404);
  if (!event.enableChat) {
    return jsonError("Анонімний чат вимкнений організатором для цієї події", 403);
  }
  if (event.status !== "DRAWN" && event.status !== "COMPLETED") {
    return jsonError("Чат доступний лише після жеребкування", 400);
  }

  const participantId = await getAuthenticatedParticipantId(slug);
  if (!participantId) return jsonError("Необхідно увійти", 401);

  const url = new URL(request.url);
  const thread = url.searchParams.get("thread");
  if (thread !== "as_santa" && thread !== "as_recipient") {
    return jsonError("Невірний параметр thread");
  }

  const assignment = await resolveAssignment(event.id, participantId, thread);
  if (!assignment) {
    return jsonError("Призначення не знайдено", 404);
  }

  const rows = await db
    .select({
      id: messages.id,
      senderRole: messages.senderRole,
      content: messages.content,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.assignmentId, assignment.id))
    .orderBy(asc(messages.createdAt));

  return NextResponse.json({
    messages: rows.map((m) => ({
      ...m,
      isMine:
        (thread === "as_santa" && m.senderRole === "santa") ||
        (thread === "as_recipient" && m.senderRole === "recipient"),
    })),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const event = await getEventBySlug(slug);
  if (!event) return jsonError("Подію не знайдено", 404);
  if (!event.enableChat) {
    return jsonError("Анонімний чат вимкнений організатором для цієї події", 403);
  }
  if (event.status === "COMPLETED") {
    return jsonError("Подію завершено, надсилати нові повідомлення не можна", 400);
  }
  if (event.status !== "DRAWN") {
    return jsonError("Чат доступний лише після жеребкування", 400);
  }

  const participantId = await getAuthenticatedParticipantId(slug);
  if (!participantId) return jsonError("Необхідно увійти", 401);

  try {
    const body = await request.json();
    const thread = body.thread;
    if (thread !== "as_santa" && thread !== "as_recipient") {
      return jsonError("Невірний параметр thread");
    }

    const content =
      typeof body.content === "string" ? body.content.trim().slice(0, 1000) : "";
    if (!content) {
      return jsonError("Повідомлення не може бути порожнім");
    }

    const assignment = await resolveAssignment(event.id, participantId, thread);
    if (!assignment) {
      return jsonError("Призначення не знайдено", 404);
    }

    const id = crypto.randomUUID();
    const createdAt = Date.now();
    const senderRole = thread === "as_santa" ? "santa" : "recipient";

    await db.insert(messages).values({
      id,
      eventId: event.id,
      assignmentId: assignment.id,
      senderRole,
      content,
      createdAt,
    });

    // Notify the other participant in Telegram (with 5-min cooldown per direction)
    const isFromSanta = senderRole === "santa";
    const targetParticipantId = isFromSanta
      ? assignment.recipientId
      : assignment.santaId;
    const lastNotifiedAt = isFromSanta
      ? assignment.lastRecipientChatNotifiedAt
      : assignment.lastSantaChatNotifiedAt;

    if (!isWithinNotificationCooldown(lastNotifiedAt, createdAt)) {
      const [target] = await db
        .select({ telegramUserId: participants.telegramUserId })
        .from(participants)
        .where(eq(participants.id, targetParticipantId));

      const targetChatId = target?.telegramUserId;
      if (targetChatId) {
        const cooldownCol = isFromSanta
          ? assignments.lastRecipientChatNotifiedAt
          : assignments.lastSantaChatNotifiedAt;
        const cutoff = createdAt - NOTIFICATION_COOLDOWN_MS;

        const claimed = await db
          .update(assignments)
          .set(
            isFromSanta
              ? { lastRecipientChatNotifiedAt: createdAt }
              : { lastSantaChatNotifiedAt: createdAt }
          )
          .where(
            and(
              eq(assignments.id, assignment.id),
              or(isNull(cooldownCol), lte(cooldownCol, cutoff))
            )
          )
          .returning({ id: assignments.id });

        if (claimed.length > 0) {
          const baseUrl = getPublicAppBaseUrl(new URL(request.url).origin);
          const payload = buildChatNotificationTelegramPayload({
            eventTitle: event.title,
            slug: event.slug,
            senderRole,
            baseUrl,
          });

          after(async () => {
            const res = await sendTelegramMessage({
              chatId: targetChatId,
              text: payload.text,
              inlineKeyboard: payload.inlineKeyboard,
            });
            if (!res.ok) {
              console.warn("Telegram chat notification failed:", res.error);
            }
          });
        }
      }
    }

    return NextResponse.json(
      {
        message: {
          id,
          senderRole,
          content,
          createdAt,
          isMine: true,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/events/[slug]/chat error:", err);
    return jsonError("Не вдалося надіслати повідомлення", 500);
  }
}
