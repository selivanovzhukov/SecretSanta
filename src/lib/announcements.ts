import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  announcements,
  botUsers,
  events,
  participants,
  wishlistItems,
} from "@/db/schema";
import {
  type InlineKeyboardButton,
  sendTelegramMessage,
} from "@/lib/telegram";

export function parseOwnerTelegramIds(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
  );
}

export function isOwnerTelegramUser(tgUserId: string): boolean {
  const owners = parseOwnerTelegramIds(process.env.OWNER_TELEGRAM_USER_ID);
  return owners.has(tgUserId);
}

export async function upsertBotUser(tgUserId: string): Promise<void> {
  const now = Date.now();
  await db
    .insert(botUsers)
    .values({
      telegramUserId: tgUserId,
      updatesOptIn: true,
      createdAt: now,
      lastSeenAt: now,
    })
    .onConflictDoUpdate({
      target: botUsers.telegramUserId,
      set: { lastSeenAt: now },
    });
}

export async function setBotUserUpdatesOptIn(
  tgUserId: string,
  optIn: boolean
): Promise<void> {
  const now = Date.now();
  await db
    .insert(botUsers)
    .values({
      telegramUserId: tgUserId,
      updatesOptIn: optIn,
      createdAt: now,
      lastSeenAt: now,
    })
    .onConflictDoUpdate({
      target: botUsers.telegramUserId,
      set: { updatesOptIn: optIn, lastSeenAt: now },
    });
}

export async function getBotUserUpdatesOptIn(
  tgUserId: string
): Promise<boolean> {
  const [row] = await db
    .select({ updatesOptIn: botUsers.updatesOptIn })
    .from(botUsers)
    .where(eq(botUsers.telegramUserId, tgUserId));
  return row ? row.updatesOptIn : true;
}

export async function syncExistingTelegramUsersToBotUsers(): Promise<void> {
  const [creatorRows, participantRows, wishlistRows] = await Promise.all([
    db
      .select({ id: events.creatorTelegramUserId })
      .from(events)
      .where(isNotNull(events.creatorTelegramUserId)),
    db
      .select({ id: participants.telegramUserId })
      .from(participants)
      .where(isNotNull(participants.telegramUserId)),
    db
      .select({ id: wishlistItems.telegramUserId })
      .from(wishlistItems)
      .where(isNotNull(wishlistItems.telegramUserId)),
  ]);

  const ids = new Set<string>();
  for (const r of [...creatorRows, ...participantRows, ...wishlistRows]) {
    if (r.id && /^\d+$/.test(r.id)) {
      ids.add(r.id);
    }
  }

  if (ids.size === 0) return;
  const now = Date.now();
  const rows = [...ids].map((telegramUserId) => ({
    telegramUserId,
    updatesOptIn: true,
    createdAt: now,
    lastSeenAt: now,
  }));

  // Insert in chunks to stay well under SQLite variable limits
  const chunkSize = 100;
  for (let i = 0; i < rows.length; i += chunkSize) {
    await db
      .insert(botUsers)
      .values(rows.slice(i, i + chunkSize))
      .onConflictDoNothing();
  }
}

export async function getSubscribedRecipientIds(): Promise<string[]> {
  await syncExistingTelegramUsersToBotUsers();
  const rows = await db
    .select({ telegramUserId: botUsers.telegramUserId })
    .from(botUsers)
    .where(eq(botUsers.updatesOptIn, true));
  return rows.map((r) => r.telegramUserId);
}

export function isTelegramBlockedError(error?: string): boolean {
  if (!error) return false;
  const lower = error.toLowerCase();
  return (
    lower.includes("403") ||
    lower.includes("blocked by the user") ||
    lower.includes("user is deactivated") ||
    lower.includes("chat not found") ||
    lower.includes("bot can't initiate conversation")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendAnnouncementBroadcast(params: {
  announcementId: string;
  baseUrl: string;
}): Promise<{
  alreadyProcessed: boolean;
  sentCount: number;
  failedCount: number;
  total: number;
}> {
  const { announcementId, baseUrl } = params;

  // Atomically claim the DRAFT so double-tapping cannot send twice
  const claimed = await db
    .update(announcements)
    .set({ status: "SENT", sentAt: Date.now() })
    .where(
      and(
        eq(announcements.id, announcementId),
        eq(announcements.status, "DRAFT")
      )
    )
    .returning();

  if (claimed.length === 0) {
    return { alreadyProcessed: true, sentCount: 0, failedCount: 0, total: 0 };
  }

  const announcement = claimed[0];
  const recipients = await getSubscribedRecipientIds();

  const keyboard: InlineKeyboardButton[][] = [];
  if (baseUrl.startsWith("https://")) {
    keyboard.push([
      { text: "🎁 Відкрити додаток", web_app: { url: baseUrl } },
    ]);
  }
  keyboard.push([
    { text: "🔕 Не отримувати новини", callback_data: "updates_off" },
  ]);

  let sentCount = 0;
  let failedCount = 0;

  for (let i = 0; i < recipients.length; i++) {
    const chatId = recipients[i];
    const res = await sendTelegramMessage({
      chatId,
      text: announcement.text,
      inlineKeyboard: keyboard,
    });

    if (res.ok) {
      sentCount++;
    } else {
      failedCount++;
      if (isTelegramBlockedError(res.error)) {
        await db
          .update(botUsers)
          .set({ updatesOptIn: false })
          .where(eq(botUsers.telegramUserId, chatId));
      }
    }

    // Pace requests to stay safely within Telegram's ~30 msg/sec broadcast limit
    if (i < recipients.length - 1) {
      await sleep(40);
    }
  }

  await db
    .update(announcements)
    .set({ sentCount, failedCount, sentAt: Date.now() })
    .where(eq(announcements.id, announcement.id));

  return {
    alreadyProcessed: false,
    sentCount,
    failedCount,
    total: recipients.length,
  };
}
