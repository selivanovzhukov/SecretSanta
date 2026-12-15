export interface ChangelogEntry {
  id: string;
  date: string;
  title: string;
  badge?: string;
  items: string[];
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    id: "2026-12-15-wishlist-links",
    date: "15 грудня 2026",
    title: "Вішліст за посиланням прямо в боті",
    badge: "Нове",
    items: [
      "Просто надішліть боту посилання на товар (можна з коментарем, напр. розмір чи колір) або текстове побажання — бот сам підтягне назву, фото й ціну.",
      "Кілька подій із різними бюджетами? Обирайте кнопками, в яких саме подіях показати товар, із м'якою підказкою ⚠️, якщо ціна перевищує бюджет.",
      "З'явився «Мій загальний вішліст» (/wishlist та на головній сторінці) — зберігайте ідеї про запас і підтягуйте їх у нові події одним кліком.",
    ],
  },
  {
    id: "2026-12-10-telegram-notifications",
    date: "10 грудня 2026",
    title: "Сповіщення в Telegram та завершення події",
    items: [
      "Анонімний чат та оновлення вішліста отримувача тепер надсилають сповіщення прямо в Telegram із швидким переходом до потрібного розділу.",
      "Організатори можуть завершувати подію та за бажанням відкривати підсумковий звіт «Хто кому дарував».",
    ],
  },
];

export const LATEST_CHANGELOG_ID = CHANGELOG_ENTRIES[0]?.id ?? "";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function formatReleaseForTelegramHtml(entry: ChangelogEntry): string {
  const lines = [
    `✨ <b>Що нового у «Таємному Санті»: ${escapeHtml(entry.title)}</b>`,
    "",
    ...entry.items.map((item) => `• ${escapeHtml(item)}`),
  ];
  return lines.join("\n");
}
