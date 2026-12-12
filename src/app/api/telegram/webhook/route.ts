import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureDbInitialized } from "@/db";
import { events, participants } from "@/db/schema";
import { decryptSecret } from "@/lib/auth";
import {
  answerTelegramCallbackQuery,
  escapeTelegramHtml,
  getPublicAppBaseUrl,
  getTelegramMiniAppLink,
  type InlineKeyboardButton,
  sendTelegramMessage,
} from "@/lib/telegram";

interface TelegramUpdate {
  message?: {
    chat?: { id: number; type?: string };
    from?: { id: number; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from?: { id: number; first_name?: string };
    message?: { chat?: { id: number } };
    data?: string;
  };
}

function verifyWebhookSecret(request: Request): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expected) return false;
  const actual = request.headers.get("x-telegram-bot-api-secret-token") || "";
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function sendUserEventsList(
  chatId: number,
  tgUserId: string,
  baseUrl: string
) {
  await ensureDbInitialized();

  const created = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      status: events.status,
      adminTokenEnc: events.adminTokenEnc,
      createdAt: events.createdAt,
    })
    .from(events)
    .where(eq(events.creatorTelegramUserId, tgUserId))
    .orderBy(desc(events.createdAt))
    .limit(10);

  const participating = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      status: events.status,
    })
    .from(participants)
    .innerJoin(events, eq(participants.eventId, events.id))
    .where(eq(participants.telegramUserId, tgUserId))
    .orderBy(desc(events.createdAt))
    .limit(10);

  const isHttps = baseUrl.startsWith("https://");

  if (created.length === 0 && participating.length === 0) {
    await sendTelegramMessage({
      chatId,
      text: "🎁 У вас поки немає створених подій.\n\nНатисніть кнопку нижче, щоб створити першу подію Таємного Санти!",
      inlineKeyboard: isHttps
        ? [[{ text: "➕ Створити подію", web_app: { url: baseUrl } }]]
        : undefined,
    });
    return;
  }

  const lines: string[] = [];
  const keyboard: InlineKeyboardButton[][] = [];

  if (created.length > 0) {
    lines.push("📋 <b>Створені вами події:</b>");
    for (const ev of created) {
      const badge = ev.status === "DRAWN" ? "✅" : "🟡";
      const shareLink =
        getTelegramMiniAppLink(ev.slug) || `${baseUrl}/event/${ev.slug}`;
      lines.push(`\n${badge} <b>${escapeTelegramHtml(ev.title)}</b>`);
      lines.push(`Для учасників: ${shareLink}`);

      if (isHttps) {
        const adminToken = decryptSecret(ev.adminTokenEnc);
        const row: InlineKeyboardButton[] = [];
        if (adminToken) {
          row.push({
            text: `⚙️ ${ev.title.slice(0, 22)}`,
            web_app: {
              url: `${baseUrl}/event/${ev.slug}/admin?token=${encodeURIComponent(
                adminToken
              )}`,
            },
          });
        }
        row.push({
          text: `🎁 Відкрити`,
          web_app: { url: `${baseUrl}/event/${ev.slug}` },
        });
        keyboard.push(row);
      }
    }
  }

  const createdIds = new Set(created.map((e) => e.id));
  const otherParticipating = participating.filter((p) => !createdIds.has(p.id));

  if (otherParticipating.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("🎄 <b>Події, в яких ви берете участь:</b>");
    for (const ev of otherParticipating) {
      const badge = ev.status === "DRAWN" ? "✅" : "🟡";
      lines.push(`${badge} <b>${escapeTelegramHtml(ev.title)}</b>`);
      if (isHttps) {
        keyboard.push([
          {
            text: `🎁 ${ev.title.slice(0, 28)}`,
            web_app: { url: `${baseUrl}/event/${ev.slug}` },
          },
        ]);
      }
    }
  }

  if (isHttps) {
    keyboard.push([{ text: "➕ Створити нову подію", web_app: { url: baseUrl } }]);
  }

  await sendTelegramMessage({
    chatId,
    text: lines.join("\n"),
    inlineKeyboard: keyboard.length > 0 ? keyboard : undefined,
  });
}

export async function POST(request: Request) {
  if (!verifyWebhookSecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const update = (await request.json()) as TelegramUpdate;
    const baseUrl = getPublicAppBaseUrl(new URL(request.url).origin);
    const isHttps = baseUrl.startsWith("https://");

    if (update.callback_query) {
      const cb = update.callback_query;
      await answerTelegramCallbackQuery(cb.id);
      const chatId = cb.message?.chat?.id ?? cb.from?.id;
      const userId = cb.from?.id;
      if (cb.data === "my_events" && chatId && userId) {
        await sendUserEventsList(chatId, String(userId), baseUrl);
      }
      return NextResponse.json({ ok: true });
    }

    const msg = update.message;
    if (!msg?.chat?.id || !msg.from?.id || !msg.text) {
      return NextResponse.json({ ok: true });
    }

    const chatId = msg.chat.id;
    const userId = String(msg.from.id);
    const text = msg.text.trim();
    const command = text.split(/\s+/)[0].toLowerCase().split("@")[0];

    if (command === "/events" || command === "/myevents") {
      await sendUserEventsList(chatId, userId, baseUrl);
      return NextResponse.json({ ok: true });
    }

    if (command === "/start") {
      const keyboard: InlineKeyboardButton[][] = [];
      if (isHttps) {
        keyboard.push([
          { text: "🎅 Відкрити Таємного Санту", web_app: { url: baseUrl } },
        ]);
      }
      keyboard.push([{ text: "📋 Мої події", callback_data: "my_events" }]);

      await sendTelegramMessage({
        chatId,
        text:
          "🎅 <b>Вітаю у «Таємному Санті»!</b>\n\n" +
          "Тут ви можете створити подію, зібрати учасників, задати виключення пар і провести чесне жеребкування.\n\n" +
          "Після створення нової події я автоматично надішлю сюди посилання для друзів і кнопку входу в панель організатора. Також ви завжди можете переглянути список своїх подій командою /events.",
        inlineKeyboard: keyboard,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/telegram/webhook error:", err);
    return NextResponse.json({ ok: true });
  }
}
