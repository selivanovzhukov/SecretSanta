import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db, ensureDbInitialized } from "@/db";
import {
  announcements,
  events,
  eventWishlistItems,
  participants,
  wishlistItems,
} from "@/db/schema";
import {
  getBotUserUpdatesOptIn,
  getSubscribedRecipientIds,
  isOwnerTelegramUser,
  sendAnnouncementBroadcast,
  setBotUserUpdatesOptIn,
  upsertBotUser,
} from "@/lib/announcements";
import { decryptSecret } from "@/lib/auth";
import {
  CHANGELOG_ENTRIES,
  formatReleaseForTelegramHtml,
} from "@/lib/changelog";
import {
  extractUrlsAndComment,
  fetchLinkPreview,
  formatPriceDisplay,
  isPriceOverBudget,
} from "@/lib/link-preview";
import {
  answerTelegramCallbackQuery,
  editTelegramMessageText,
  escapeTelegramHtml,
  getPublicAppBaseUrl,
  getTelegramMiniAppLink,
  type InlineKeyboardButton,
  sendTelegramMessage,
} from "@/lib/telegram";
import {
  type ActiveWishlistEvent,
  getActiveWishlistEventsForTelegramUser,
  getUserGeneralWishlistItems,
  notifySantaAboutWishlistUpdate,
} from "@/lib/wishlist";

interface TelegramUpdate {
  message?: {
    message_id?: number;
    chat?: { id: number; type?: string };
    from?: { id: number; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from?: { id: number; first_name?: string };
    message?: { message_id?: number; chat?: { id: number } };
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

function generateWishlistItemId(): string {
  return crypto.randomBytes(8).toString("hex");
}

function buildWishlistItemMessage(params: {
  item: {
    id: string;
    url: string | null;
    title: string;
    priceAmount: number | null;
    priceCurrency: string | null;
    priceText: string | null;
    comment: string;
  };
  activeEvents: ActiveWishlistEvent[];
  attachedEventIds: Set<string>;
  baseUrl: string;
  heading: string;
}): { text: string; inlineKeyboard: InlineKeyboardButton[][] } {
  const { item, activeEvents, attachedEventIds, baseUrl, heading } = params;
  const lines: string[] = [heading, ""];

  lines.push(`<b>${escapeTelegramHtml(item.title)}</b>`);

  const priceDisplay = formatPriceDisplay(
    item.priceAmount,
    item.priceCurrency,
    item.priceText
  );
  if (priceDisplay) {
    lines.push(`💰 Ціна: <b>${escapeTelegramHtml(priceDisplay)}</b>`);
  }
  if (item.comment) {
    lines.push(`💬 Коментар: ${escapeTelegramHtml(item.comment)}`);
  }
  if (item.url) {
    lines.push(`🔗 ${escapeTelegramHtml(item.url)}`);
  }

  lines.push("");

  const keyboard: InlineKeyboardButton[][] = [];
  let hasOverBudgetWarning = false;

  if (activeEvents.length === 0) {
    lines.push(
      "<i>У вас поки немає активних подій із вішлістом — збережено у «Загальний список» (/wishlist). Ви зможете додати цю позицію, коли приєднаєтеся до події.</i>"
    );
  } else {
    for (const ev of activeEvents) {
      const attached = attachedEventIds.has(ev.eventId);
      const overBudget = isPriceOverBudget(
        { amount: item.priceAmount, currency: item.priceCurrency },
        ev.budget
      );
      if (overBudget) hasOverBudgetWarning = true;

      const icon = attached ? "✅" : "⬜";
      const titlePart = ev.title.slice(0, 22);
      const budgetPart = ev.budget ? ` (${ev.budget.slice(0, 14)})` : "";
      const warnPart = overBudget ? " ⚠️" : "";
      keyboard.push([
        {
          text: `${icon} ${titlePart}${budgetPart}${warnPart}`,
          callback_data: `wt:${item.id}:${ev.eventId}`,
        },
      ]);
    }

    if (attachedEventIds.size > 0) {
      lines.push(
        "<i>Натискайте на події нижче, щоб показати або прибрати цю позицію для Санти.</i>"
      );
    } else {
      lines.push(
        "<i>Оберіть події, в яких показати цю позицію Санті (товар уже збережено у «Загальному списку»):</i>"
      );
    }

    if (hasOverBudgetWarning) {
      lines.push("<i>⚠️ — ціна товару перевищує вказаний бюджет події.</i>");
    }
  }

  const bottomRow: InlineKeyboardButton[] = [];
  if (baseUrl.startsWith("https://")) {
    bottomRow.push({
      text: "📋 Загальний список",
      web_app: { url: `${baseUrl}/#wishlist` },
    });
  }
  bottomRow.push({
    text: "🗑 Видалити",
    callback_data: `wd:${item.id}`,
  });
  keyboard.push(bottomRow);

  return { text: lines.join("\n"), inlineKeyboard: keyboard };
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
      const badge =
        ev.status === "COMPLETED" ? "🏁" : ev.status === "DRAWN" ? "✅" : "🟡";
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
      const badge =
        ev.status === "COMPLETED" ? "🏁" : ev.status === "DRAWN" ? "✅" : "🟡";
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

async function sendUserWishlistSummary(
  chatId: number,
  tgUserId: string,
  baseUrl: string
) {
  await ensureDbInitialized();
  const items = await getUserGeneralWishlistItems(tgUserId);
  const isHttps = baseUrl.startsWith("https://");

  if (items.length === 0) {
    await sendTelegramMessage({
      chatId,
      text:
        "🎁 <b>Ваш загальний вішліст поки порожній</b>\n\n" +
        "Просто надішліть мені посилання на будь-який товар (можна з коментарем, напр. розмір чи колір) або звичайне текстове побажання — я збережу його й запропоную додати до потрібних подій!",
      inlineKeyboard: isHttps
        ? [[{ text: "🎁 Відкрити додаток", web_app: { url: `${baseUrl}/#wishlist` } }]]
        : undefined,
    });
    return;
  }

  const shown = items.slice(0, 15);
  const lines: string[] = [
    `🎁 <b>Ваш загальний вішліст (${items.length}):</b>`,
    "",
  ];

  for (let i = 0; i < shown.length; i++) {
    const item = shown[i];
    const price = formatPriceDisplay(
      item.priceAmount,
      item.priceCurrency,
      item.priceText
    );
    const attachedCount = item.attachedEventIds?.length ?? 0;
    const priceSuffix = price ? ` — ${escapeTelegramHtml(price)}` : "";
    const eventBadge =
      attachedCount > 0 ? ` <i>(у ${attachedCount} под.)</i>` : "";
    lines.push(
      `${i + 1}. <b>${escapeTelegramHtml(item.title.slice(0, 80))}</b>${priceSuffix}${eventBadge}`
    );
  }

  if (items.length > shown.length) {
    lines.push(`\n<i>…та ще ${items.length - shown.length} позицій у додатку.</i>`);
  }

  lines.push(
    "\n<i>Надішліть нове посилання або текст, щоб додати ще одну позицію.</i>"
  );

  await sendTelegramMessage({
    chatId,
    text: lines.join("\n"),
    inlineKeyboard: isHttps
      ? [
          [
            {
              text: "📋 Керувати вішлістом у додатку",
              web_app: { url: `${baseUrl}/#wishlist` },
            },
          ],
        ]
      : undefined,
  });
}

async function handleWishlistItemFromMessage(params: {
  chatId: number;
  tgUserId: string;
  text: string;
  baseUrl: string;
}) {
  const { chatId, tgUserId, text, baseUrl } = params;
  await ensureDbInitialized();

  const { urls, comment } = extractUrlsAndComment(text);
  const activeEvents = await getActiveWishlistEventsForTelegramUser(tgUserId);

  if (urls.length === 0) {
    // Plain text wish without URL
    const title = text.trim().slice(0, 180);
    if (!title) return;

    const now = Date.now();
    const id = generateWishlistItemId();
    const newItem = {
      id,
      telegramUserId: tgUserId,
      participantId: null,
      url: null,
      title,
      imageUrl: null,
      priceAmount: null,
      priceCurrency: null,
      priceText: null,
      comment: "",
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(wishlistItems).values(newItem);

    const attachedEventIds = new Set<string>();
    if (activeEvents.length === 1) {
      const single = activeEvents[0];
      await db.insert(eventWishlistItems).values({
        id: crypto.randomUUID(),
        eventId: single.eventId,
        participantId: single.participantId,
        itemId: newItem.id,
        createdAt: now,
      });
      attachedEventIds.add(single.eventId);

      await notifySantaAboutWishlistUpdate({
        eventId: single.eventId,
        eventTitle: single.title,
        slug: single.slug,
        eventStatus: single.status,
        recipientParticipantId: single.participantId,
        baseUrl,
      });
    }

    const payload = buildWishlistItemMessage({
      item: newItem,
      activeEvents,
      attachedEventIds,
      baseUrl,
      heading: "✨ <b>Побажання збережено у вішліст</b>",
    });

    await sendTelegramMessage({
      chatId,
      text: payload.text,
      inlineKeyboard: payload.inlineKeyboard,
    });
    return;
  }

  // Handle 1..5 product URLs in the message
  for (const url of urls) {
    const [existing] = await db
      .select()
      .from(wishlistItems)
      .where(
        and(
          eq(wishlistItems.telegramUserId, tgUserId),
          eq(wishlistItems.url, url)
        )
      )
      .limit(1);

    const now = Date.now();

    if (existing) {
      let updatedComment = existing.comment;
      if (comment && comment !== existing.comment) {
        updatedComment = comment;
        await db
          .update(wishlistItems)
          .set({ comment: updatedComment, updatedAt: now })
          .where(eq(wishlistItems.id, existing.id));
      }

      const links = await db
        .select({ eventId: eventWishlistItems.eventId })
        .from(eventWishlistItems)
        .where(eq(eventWishlistItems.itemId, existing.id));

      const attachedEventIds = new Set(links.map((l) => l.eventId));

      const payload = buildWishlistItemMessage({
        item: { ...existing, comment: updatedComment },
        activeEvents,
        attachedEventIds,
        baseUrl,
        heading: "♻️ <b>Цей товар уже є у вашому вішлісті</b>",
      });

      await sendTelegramMessage({
        chatId,
        text: payload.text,
        inlineKeyboard: payload.inlineKeyboard,
      });
      continue;
    }

    const preview = await fetchLinkPreview(url);
    const id = generateWishlistItemId();
    const newItem = {
      id,
      telegramUserId: tgUserId,
      participantId: null,
      url: preview.url,
      title: preview.title,
      imageUrl: preview.imageUrl,
      priceAmount: preview.priceAmount,
      priceCurrency: preview.priceCurrency,
      priceText: preview.priceText,
      comment,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(wishlistItems).values(newItem);

    const attachedEventIds = new Set<string>();
    if (activeEvents.length === 1) {
      const single = activeEvents[0];
      const overBudget = isPriceOverBudget(
        { amount: newItem.priceAmount, currency: newItem.priceCurrency },
        single.budget
      );
      if (!overBudget) {
        await db.insert(eventWishlistItems).values({
          id: crypto.randomUUID(),
          eventId: single.eventId,
          participantId: single.participantId,
          itemId: newItem.id,
          createdAt: now,
        });
        attachedEventIds.add(single.eventId);

        await notifySantaAboutWishlistUpdate({
          eventId: single.eventId,
          eventTitle: single.title,
          slug: single.slug,
          eventStatus: single.status,
          recipientParticipantId: single.participantId,
          baseUrl,
        });
      }
    }

    const payload = buildWishlistItemMessage({
      item: newItem,
      activeEvents,
      attachedEventIds,
      baseUrl,
      heading: "🎁 <b>Товар збережено у вішліст</b>",
    });

    await sendTelegramMessage({
      chatId,
      text: payload.text,
      inlineKeyboard: payload.inlineKeyboard,
    });
  }
}

async function handleWishlistToggleCallback(params: {
  callbackQueryId: string;
  chatId: number;
  messageId?: number;
  tgUserId: string;
  itemId: string;
  eventId: string;
  baseUrl: string;
}) {
  const { callbackQueryId, chatId, messageId, tgUserId, itemId, eventId, baseUrl } =
    params;
  await ensureDbInitialized();

  const [item] = await db
    .select()
    .from(wishlistItems)
    .where(
      and(
        eq(wishlistItems.id, itemId),
        eq(wishlistItems.telegramUserId, tgUserId)
      )
    );

  if (!item) {
    await answerTelegramCallbackQuery(callbackQueryId, "Позицію вже видалено");
    return;
  }

  const activeEvents = await getActiveWishlistEventsForTelegramUser(tgUserId);
  const targetEvent = activeEvents.find((ev) => ev.eventId === eventId);

  if (!targetEvent) {
    await answerTelegramCallbackQuery(
      callbackQueryId,
      "Подія недоступна або вже завершена"
    );
    return;
  }

  const [existingLink] = await db
    .select({ id: eventWishlistItems.id })
    .from(eventWishlistItems)
    .where(
      and(
        eq(eventWishlistItems.participantId, targetEvent.participantId),
        eq(eventWishlistItems.itemId, item.id)
      )
    );

  if (existingLink) {
    await db
      .delete(eventWishlistItems)
      .where(eq(eventWishlistItems.id, existingLink.id));
    await answerTelegramCallbackQuery(
      callbackQueryId,
      `Прибрано з «${targetEvent.title.slice(0, 30)}»`
    );
  } else {
    await db.insert(eventWishlistItems).values({
      id: crypto.randomUUID(),
      eventId: targetEvent.eventId,
      participantId: targetEvent.participantId,
      itemId: item.id,
      createdAt: Date.now(),
    });
    await answerTelegramCallbackQuery(
      callbackQueryId,
      `Додано до «${targetEvent.title.slice(0, 30)}»`
    );

    await notifySantaAboutWishlistUpdate({
      eventId: targetEvent.eventId,
      eventTitle: targetEvent.title,
      slug: targetEvent.slug,
      eventStatus: targetEvent.status,
      recipientParticipantId: targetEvent.participantId,
      baseUrl,
    });
  }

  const updatedLinks = await db
    .select({ eventId: eventWishlistItems.eventId })
    .from(eventWishlistItems)
    .where(eq(eventWishlistItems.itemId, item.id));
  const attachedEventIds = new Set(updatedLinks.map((l) => l.eventId));

  if (messageId) {
    const payload = buildWishlistItemMessage({
      item,
      activeEvents,
      attachedEventIds,
      baseUrl,
      heading: item.url
        ? "🎁 <b>Товар збережено у вішліст</b>"
        : "✨ <b>Побажання збережено у вішліст</b>",
    });

    await editTelegramMessageText({
      chatId,
      messageId,
      text: payload.text,
      inlineKeyboard: payload.inlineKeyboard,
    });
  }
}

async function handleWishlistDeleteCallback(params: {
  callbackQueryId: string;
  chatId: number;
  messageId?: number;
  tgUserId: string;
  itemId: string;
}) {
  const { callbackQueryId, chatId, messageId, tgUserId, itemId } = params;
  await ensureDbInitialized();

  const deleted = await db
    .delete(wishlistItems)
    .where(
      and(
        eq(wishlistItems.id, itemId),
        eq(wishlistItems.telegramUserId, tgUserId)
      )
    )
    .returning({ title: wishlistItems.title });

  if (deleted.length === 0) {
    await answerTelegramCallbackQuery(callbackQueryId, "Позицію вже видалено");
    return;
  }

  await answerTelegramCallbackQuery(callbackQueryId, "Видалено з вішліста");

  if (messageId) {
    await editTelegramMessageText({
      chatId,
      messageId,
      text: `🗑 <i>Видалено з вішліста: ${escapeTelegramHtml(deleted[0].title)}</i>`,
    });
  }
}

async function sendUpdatesPreferenceMessage(
  chatId: number,
  tgUserId: string
) {
  await ensureDbInitialized();
  const optedIn = await getBotUserUpdatesOptIn(tgUserId);
  await sendTelegramMessage({
    chatId,
    text: optedIn
      ? "🔔 <b>Сповіщення про нові фічі увімкнено.</b>\n\nЯ інколи надсилатиму короткі повідомлення про великі оновлення «Таємного Санти»."
      : "🔕 <b>Сповіщення про нові фічі вимкнено.</b>\n\nВи не отримуватимете розсилки про оновлення (важливі сповіщення про чат, жеребкування та вішлісти працюватимуть як завжди).",
    inlineKeyboard: [
      [
        optedIn
          ? { text: "🔕 Вимкнути новини", callback_data: "updates_off" }
          : { text: "🔔 Увімкнути новини", callback_data: "updates_on" },
      ],
    ],
  });
}

async function handleAnnounceCommand(params: {
  chatId: number;
  tgUserId: string;
  rawText: string;
}) {
  const { chatId, tgUserId, rawText } = params;
  if (!isOwnerTelegramUser(tgUserId)) {
    await sendTelegramMessage({
      chatId,
      text: "⛔ Ця команда доступна лише адміністратору бота.",
    });
    return;
  }

  await ensureDbInitialized();
  const customBody = rawText.replace(/^\/announce(?:@\w+)?\s*/i, "").trim();

  let releaseId: string | null = null;
  let broadcastHtml: string;

  if (customBody) {
    broadcastHtml = `✨ <b>Оновлення «Таємного Санти»</b>\n\n${escapeTelegramHtml(
      customBody
    )}`;
  } else {
    const latest = CHANGELOG_ENTRIES[0];
    if (!latest) {
      await sendTelegramMessage({
        chatId,
        text: "Не знайдено жодного запису в changelog. Напишіть текст після команди: /announce Текст новини",
      });
      return;
    }
    releaseId = latest.id;
    broadcastHtml = formatReleaseForTelegramHtml(latest);
  }

  const recipients = await getSubscribedRecipientIds();
  const draftId = crypto.randomBytes(8).toString("hex");

  await db.insert(announcements).values({
    id: draftId,
    releaseId,
    text: broadcastHtml,
    createdByTelegramUserId: tgUserId,
    status: "DRAFT",
    sentCount: 0,
    failedCount: 0,
    createdAt: Date.now(),
    sentAt: null,
  });

  await sendTelegramMessage({
    chatId,
    text:
      `📣 <b>Прев'ю розсилки</b> (отримувачів: <b>${recipients.length}</b>)\n` +
      `────────────────────\n` +
      `${broadcastHtml}\n` +
      `────────────────────\n` +
      `<i>Підтвердіть відправку або скасуйте чернетку.</i>`,
    inlineKeyboard: [
      [
        {
          text: `✅ Розіслати (${recipients.length})`,
          callback_data: `ann_send:${draftId}`,
        },
        {
          text: "❌ Скасувати",
          callback_data: `ann_cancel:${draftId}`,
        },
      ],
    ],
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
      const chatId = cb.message?.chat?.id ?? cb.from?.id;
      const messageId = cb.message?.message_id;
      const userId = cb.from?.id;
      const data = cb.data || "";

      if (data === "my_events" && chatId && userId) {
        await answerTelegramCallbackQuery(cb.id);
        await sendUserEventsList(chatId, String(userId), baseUrl);
        return NextResponse.json({ ok: true });
      }

      if (data === "my_wishlist" && chatId && userId) {
        await answerTelegramCallbackQuery(cb.id);
        await sendUserWishlistSummary(chatId, String(userId), baseUrl);
        return NextResponse.json({ ok: true });
      }

      if ((data === "updates_off" || data === "updates_on") && chatId && userId) {
        await ensureDbInitialized();
        const optIn = data === "updates_on";
        await setBotUserUpdatesOptIn(String(userId), optIn);
        await answerTelegramCallbackQuery(
          cb.id,
          optIn
            ? "Сповіщення про новини увімкнено"
            : "Сповіщення про новини вимкнено"
        );
        await sendTelegramMessage({
          chatId,
          text: optIn
            ? "🔔 Ви знову підписані на новини про оновлення «Таємного Санти»."
            : "🔕 Ви відписалися від новин про оновлення. Повернути підписку можна будь-коли командою /updates.",
        });
        return NextResponse.json({ ok: true });
      }

      if (data.startsWith("ann_cancel:") && chatId && userId) {
        if (!isOwnerTelegramUser(String(userId))) {
          await answerTelegramCallbackQuery(cb.id, "Немає доступу");
          return NextResponse.json({ ok: true });
        }
        const draftId = data.slice("ann_cancel:".length);
        await ensureDbInitialized();
        await db
          .update(announcements)
          .set({ status: "CANCELLED" })
          .where(
            and(
              eq(announcements.id, draftId),
              eq(announcements.status, "DRAFT")
            )
          );
        await answerTelegramCallbackQuery(cb.id, "Розсилку скасовано");
        if (messageId) {
          await editTelegramMessageText({
            chatId,
            messageId,
            text: "❌ <i>Розсилку скасовано.</i>",
          });
        }
        return NextResponse.json({ ok: true });
      }

      if (data.startsWith("ann_send:") && chatId && userId) {
        if (!isOwnerTelegramUser(String(userId))) {
          await answerTelegramCallbackQuery(cb.id, "Немає доступу");
          return NextResponse.json({ ok: true });
        }
        const draftId = data.slice("ann_send:".length);
        await ensureDbInitialized();
        await answerTelegramCallbackQuery(cb.id, "Запускаю розсилку…");
        if (messageId) {
          await editTelegramMessageText({
            chatId,
            messageId,
            text: "⏳ <i>Триває розсилка оновлення користувачам…</i>",
          });
        }
        const result = await sendAnnouncementBroadcast({
          announcementId: draftId,
          baseUrl,
        });
        if (messageId) {
          const summaryText = result.alreadyProcessed
            ? "ℹ️ <i>Ця чернетка вже була відправлена або скасована.</i>"
            : `✅ <b>Розсилку завершено!</b>\n\n` +
              `👥 Всього підписників: <b>${result.total}</b>\n` +
              `📨 Успішно надіслано: <b>${result.sentCount}</b>\n` +
              `⚠️ Не доставлено / заблоковано: <b>${result.failedCount}</b>`;
          await editTelegramMessageText({
            chatId,
            messageId,
            text: summaryText,
          });
        }
        return NextResponse.json({ ok: true });
      }

      if (data.startsWith("wt:") && chatId && userId) {
        const [, itemId, eventId] = data.split(":");
        if (itemId && eventId) {
          await handleWishlistToggleCallback({
            callbackQueryId: cb.id,
            chatId,
            messageId,
            tgUserId: String(userId),
            itemId,
            eventId,
            baseUrl,
          });
          return NextResponse.json({ ok: true });
        }
      }

      if (data.startsWith("wd:") && chatId && userId) {
        const itemId = data.slice(3);
        if (itemId) {
          await handleWishlistDeleteCallback({
            callbackQueryId: cb.id,
            chatId,
            messageId,
            tgUserId: String(userId),
            itemId,
          });
          return NextResponse.json({ ok: true });
        }
      }

      await answerTelegramCallbackQuery(cb.id);
      return NextResponse.json({ ok: true });
    }

    const msg = update.message;
    if (!msg?.chat?.id || !msg.from?.id || !msg.text) {
      return NextResponse.json({ ok: true });
    }

    const chatId = msg.chat.id;
    const userId = String(msg.from.id);
    const text = msg.text.trim();
    const isPrivateChat = !msg.chat.type || msg.chat.type === "private";
    const command = text.startsWith("/")
      ? text.split(/\s+/)[0].toLowerCase().split("@")[0]
      : null;

    if (isPrivateChat) {
      await ensureDbInitialized();
      await upsertBotUser(userId);
    }

    if (command === "/events" || command === "/myevents") {
      await sendUserEventsList(chatId, userId, baseUrl);
      return NextResponse.json({ ok: true });
    }

    if (command === "/wishlist" || command === "/mywishlist") {
      await sendUserWishlistSummary(chatId, userId, baseUrl);
      return NextResponse.json({ ok: true });
    }

    if (command === "/updates") {
      await sendUpdatesPreferenceMessage(chatId, userId);
      return NextResponse.json({ ok: true });
    }

    if (command === "/announce" && isPrivateChat) {
      await handleAnnounceCommand({
        chatId,
        tgUserId: userId,
        rawText: text,
      });
      return NextResponse.json({ ok: true });
    }

    if (command === "/start") {
      const keyboard: InlineKeyboardButton[][] = [];
      if (isHttps) {
        keyboard.push([
          { text: "🎅 Відкрити Таємного Санту", web_app: { url: baseUrl } },
        ]);
      }
      keyboard.push([
        { text: "📋 Мої події", callback_data: "my_events" },
        { text: "🎁 Мій вішліст", callback_data: "my_wishlist" },
      ]);

      await sendTelegramMessage({
        chatId,
        text:
          "🎅 <b>Вітаю у «Таємному Санті»!</b>\n\n" +
          "Тут ви можете створити подію, зібрати учасників, задати виключення пар і провести чесне жеребкування.\n\n" +
          "🎁 <b>Швидкий вішліст:</b> просто надішліть мені посилання на товар (можна з коментарем) або текстове побажання — я збережу його й дам обрати, у яких подіях показати його Санті!\n\n" +
          "Команди: /events — ваші події, /wishlist — ваш загальний вішліст.",
        inlineKeyboard: keyboard,
      });
      return NextResponse.json({ ok: true });
    }

    // Any non-command text or URL in a private chat -> save to wishlist
    if (!command && isPrivateChat && text.length > 0) {
      await handleWishlistItemFromMessage({
        chatId,
        tgUserId: userId,
        text,
        baseUrl,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/telegram/webhook error:", err);
    return NextResponse.json({ ok: true });
  }
}
