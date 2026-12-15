import crypto from "node:crypto";

export interface TelegramWebAppUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface VerifiedTelegramInitData {
  user: TelegramWebAppUser;
  authDate: number;
  startParam?: string;
}

const MAX_AUTH_AGE_SECONDS = 60 * 60 * 24; // 24 hours

/**
 * Verifies Telegram WebApp initData signature using HMAC-SHA256
 * per official Telegram Mini Apps documentation.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): VerifiedTelegramInitData | null {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return null;

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();

  const expectedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const hashBuf = Buffer.from(hash.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (
    hashBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(hashBuf, expectedBuf)
  ) {
    return null;
  }

  const authDateRaw = params.get("auth_date");
  const authDate = authDateRaw ? Number(authDateRaw) : 0;
  if (!Number.isFinite(authDate) || authDate <= 0) return null;
  if (nowSeconds - authDate > MAX_AUTH_AGE_SECONDS) return null;

  const userRaw = params.get("user");
  if (!userRaw) return null;

  try {
    const user = JSON.parse(userRaw) as TelegramWebAppUser;
    if (
      !user ||
      typeof user.id !== "number" ||
      typeof user.first_name !== "string"
    ) {
      return null;
    }
    return {
      user,
      authDate,
      startParam: params.get("start_param") || undefined,
    };
  } catch {
    return null;
  }
}

export function formatTelegramDisplayName(user: TelegramWebAppUser): string {
  const full = [user.first_name, user.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  return full.slice(0, 60) || user.username || `User ${user.id}`;
}

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function getPublicAppBaseUrl(fallbackOrigin?: string): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;

  if (fallbackOrigin && fallbackOrigin.startsWith("https://")) {
    return fallbackOrigin.replace(/\/+$/, "");
  }

  return (fallbackOrigin || "http://localhost:3000").replace(/\/+$/, "");
}

export function getTelegramMiniAppLink(slug?: string): string | null {
  const base = process.env.NEXT_PUBLIC_TELEGRAM_APP_URL?.trim();
  if (!base) return null;
  const cleanBase = base.replace(/\/+$/, "");
  return slug ? `${cleanBase}?startapp=${encodeURIComponent(slug)}` : cleanBase;
}

export interface InlineKeyboardButton {
  text: string;
  url?: string;
  callback_data?: string;
  web_app?: { url: string };
}

export async function sendTelegramMessage(options: {
  chatId: string | number;
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
}): Promise<{ ok: boolean; error?: string }> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: options.chatId,
          text: options.text,
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          ...(options.inlineKeyboard
            ? { reply_markup: { inline_keyboard: options.inlineKeyboard } }
            : {}),
        }),
      }
    );

    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function answerTelegramCallbackQuery(
  callbackQueryId: string,
  text?: string
): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return;
  try {
    await fetch(
      `https://api.telegram.org/bot${botToken}/answerCallbackQuery`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          ...(text ? { text } : {}),
        }),
      }
    );
  } catch {
    // Ignore non-critical callback ack errors
  }
}

export async function editTelegramMessageText(options: {
  chatId: string | number;
  messageId: number;
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
}): Promise<{ ok: boolean; error?: string }> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN is not configured" };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/editMessageText`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: options.chatId,
          message_id: options.messageId,
          text: options.text,
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          ...(options.inlineKeyboard
            ? { reply_markup: { inline_keyboard: options.inlineKeyboard } }
            : {}),
        }),
      }
    );

    const data = (await res.json()) as { ok?: boolean; description?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.description || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export function buildEventCreatedTelegramPayload(params: {
  title: string;
  slug: string;
  budget?: string;
  eventDate?: string;
  adminToken?: string | null;
  baseUrl: string;
}): { text: string; inlineKeyboard: InlineKeyboardButton[][] } {
  const tgShareLink = getTelegramMiniAppLink(params.slug);
  const webEventUrl = `${params.baseUrl}/event/${params.slug}`;
  const shareTarget = tgShareLink || webEventUrl;

  const lines = [
    `🎅 <b>Подію створено: ${escapeTelegramHtml(params.title)}</b>`,
  ];
  if (params.budget) {
    lines.push(`💰 Бюджет: ${escapeTelegramHtml(params.budget)}`);
  }
  if (params.eventDate) {
    lines.push(`📅 Дата: ${escapeTelegramHtml(params.eventDate)}`);
  }
  lines.push("");
  lines.push(`🔗 <b>Посилання для учасників:</b>`);
  lines.push(shareTarget);
  lines.push("");
  lines.push(
    `<i>Використовуйте кнопку «Панель організатора» нижче, щоб керувати списком і запустити жеребкування.</i>`
  );

  const inlineKeyboard: InlineKeyboardButton[][] = [];
  const isHttps = params.baseUrl.startsWith("https://");

  if (params.adminToken && isHttps) {
    inlineKeyboard.push([
      {
        text: "⚙️ Панель організатора",
        web_app: {
          url: `${params.baseUrl}/event/${params.slug}/admin?token=${encodeURIComponent(
            params.adminToken
          )}`,
        },
      },
    ]);
  }

  const secondRow: InlineKeyboardButton[] = [];
  if (isHttps) {
    secondRow.push({
      text: "🎁 Відкрити подію",
      web_app: { url: webEventUrl },
    });
  }
  secondRow.push({
    text: "📨 Поділитися з друзями",
    url: `https://t.me/share/url?url=${encodeURIComponent(
      shareTarget
    )}&text=${encodeURIComponent(
      `Приєднуйся до Таємного Санти: ${params.title}`
    )}`,
  });
  inlineKeyboard.push(secondRow);

  return { text: lines.join("\n"), inlineKeyboard };
}

export const NOTIFICATION_COOLDOWN_MS = 5 * 60 * 1000;

export function isWithinNotificationCooldown(
  lastNotifiedAt: number | null | undefined,
  nowMs: number = Date.now(),
  cooldownMs: number = NOTIFICATION_COOLDOWN_MS
): boolean {
  return (
    typeof lastNotifiedAt === "number" &&
    Number.isFinite(lastNotifiedAt) &&
    nowMs - lastNotifiedAt < cooldownMs
  );
}

export function buildChatNotificationTelegramPayload(params: {
  eventTitle: string;
  slug: string;
  senderRole: "santa" | "recipient";
  baseUrl: string;
}): { text: string; inlineKeyboard?: InlineKeyboardButton[][] } {
  const isFromSanta = params.senderRole === "santa";
  const heading = isFromSanta
    ? "💬 <b>Нове повідомлення від вашого Таємного Санти</b>"
    : "💬 <b>Нове повідомлення від вашого отримувача</b>";

  const lines = [
    heading,
    "",
    `🎄 Подія: <b>${escapeTelegramHtml(params.eventTitle)}</b>`,
    "",
    "<i>Відкрийте подію, щоб прочитати та відповісти анонімно.</i>",
  ];

  const isHttps = params.baseUrl.startsWith("https://");
  const targetThread = isFromSanta ? "as_recipient" : "as_santa";
  const targetUrl = `${params.baseUrl}/event/${params.slug}?chat=${targetThread}#chat`;

  return {
    text: lines.join("\n"),
    inlineKeyboard: isHttps
      ? [[{ text: "💬 Відкрити чат", web_app: { url: targetUrl } }]]
      : undefined,
  };
}

export function buildWishlistUpdatedTelegramPayload(params: {
  eventTitle: string;
  slug: string;
  baseUrl: string;
}): { text: string; inlineKeyboard?: InlineKeyboardButton[][] } {
  const lines = [
    "🎁 <b>Ваш отримувач оновив вішліст</b>",
    "",
    `🎄 Подія: <b>${escapeTelegramHtml(params.eventTitle)}</b>`,
    "",
    "<i>Відкрийте подію, щоб переглянути оновлені побажання.</i>",
  ];

  const isHttps = params.baseUrl.startsWith("https://");
  const targetUrl = `${params.baseUrl}/event/${params.slug}?focus=wishlist#recipient-wishlist`;

  return {
    text: lines.join("\n"),
    inlineKeyboard: isHttps
      ? [[{ text: "🎁 Переглянути вішліст", web_app: { url: targetUrl } }]]
      : undefined,
  };
}
