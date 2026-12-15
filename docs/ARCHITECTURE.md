# Технічна архітектура (Secret Santa)

## 1. Технологічний стек
- **Фреймворк:** Next.js 15+ (App Router, TypeScript)
- **Стилізація:** Tailwind CSS
- **База даних:** SQLite (локальний файл `data/secretsanta.db`) + Drizzle ORM (`better-sqlite3`)
- **Тестування:** Vitest (юніт-тести для алгоритму жеребкування та валідації)
- **Іконки:** `lucide-react`

---

## 2. Структура проєкту
```text
d:\Projects\SecretSanta\
├── docs/
│   ├── SPEC.md                 # Функціональна специфікація
│   └── ARCHITECTURE.md         # Технічна архітектура
├── src/
│   ├── app/
│   │   ├── page.tsx            # Головна: створення нової події
│   │   ├── event/[slug]/
│   │   │   ├── page.tsx        # Сторінка події для учасника
│   │   │   └── admin/page.tsx  # Кабінет організатора
│   │   └── api/
│   │       ├── events/         # REST API роути подій, учасників, вішлістів події та чату
│   │       ├── wishlist/       # REST API загального вішліста користувача (Telegram)
│   │       └── telegram/       # Webhook Telegram-бота
│   ├── db/
│   │   ├── schema.ts           # Drizzle ORM схема SQLite / libSQL
│   │   └── index.ts            # Підключення до libSQL/SQLite та ідемпотентна ініціалізація
│   ├── lib/
│   │   ├── draw.ts             # Алгоритм жеребкування з виключеннями
│   │   ├── auth.ts             # Хешування PIN, підпис/перевірка сесійних токенів
│   │   ├── link-preview.ts     # SSRF-безпечний парсер OpenGraph/JSON-LD для URL товарів
│   │   ├── budget-utils.ts     # Парсинг ціни/бюджету та порівняння з бюджетом (client-safe)
│   │   ├── wishlist.ts         # Хелпери вішліста та сповіщень Санті
│   │   ├── changelog.ts        # Список релізів «Що нового?» та форматування для Telegram
│   │   ├── announcements.ts    # Підписники бота (bot_users) і rate-limited розсилка /announce
│   │   ├── telegram.ts         # Верифікація initData та Telegram Bot API клієнт
│   │   ├── platform.ts         # Абстракція платформи (Web / Telegram WebApp)
│   │   └── i18n/               # Словники локалізації (uk.ts, index.ts)
│   └── components/             # UI-компоненти (форми, картки товарів, вішлісти, чат)
├── drizzle.config.ts
└── package.json
```

---

## 3. Схема бази даних (SQLite)

### `events`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | UUID події |
| `slug` | `TEXT UNIQUE` | Короткий URL-ідентифікатор (наприклад, `winter-2026-x8k2`) |
| `title` | `TEXT` | Назва події |
| `description` | `TEXT` | Опис / правила обміну |
| `budget` | `TEXT` | Бюджет (наприклад, «500 грн») |
| `eventDate` | `TEXT` | Дата обміну (ISO або довільний рядок) |
| `location` | `TEXT` | Місце або формат |
| `allowSelfRegister` | `INTEGER` | `1` — учасники можуть самі додаватися, `0` — лише організатор |
| `enableWishlist` | `INTEGER` | `1` — вішлісти увімкнені, `0` — вимкнені |
| `enableChat` | `INTEGER` | `1` — анонімний чат увімкнений, `0` — вимкнений |
| `status` | `TEXT` | `'OPEN'` \| `'DRAWN'` |
| `adminTokenHash` | `TEXT` | Хеш секретного токена організатора |
| `adminTokenEnc` | `TEXT NULL` | Зашифрований (AES-256-GCM) адмін-токен для повернення організатору в Telegram |
| `creatorTelegramUserId` | `TEXT NULL` | Telegram ID організатора, який створив подію |
| `createdAt` | `INTEGER` | Timestamp створення |

### `participants`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | UUID учасника |
| `eventId` | `TEXT FK` | Посилання на `events.id` (ON DELETE CASCADE) |
| `name` | `TEXT` | Ім'я учасника (унікальне в межах події) |
| `pinHash` | `TEXT NULL` | Хеш персонального PIN-коду (`null`, якщо ще не активований) |
| `wishlist` | `TEXT` | Текст вішліста |
| `telegramUserId` | `TEXT NULL` | Резерв для майбутньої інтеграції з Telegram Mini App |
| `createdAt` | `INTEGER` | Timestamp |

### `exclusions`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | UUID |
| `eventId` | `TEXT FK` | Посилання на `events.id` |
| `santaId` | `TEXT FK` | Хто не може дарувати |
| `recipientId` | `TEXT FK` | Кому не може дарувати |

### `assignments`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | UUID |
| `eventId` | `TEXT FK` | Посилання на `events.id` |
| `santaId` | `TEXT FK` | Учасник-Санта (унікальний у межах події) |
| `recipientId` | `TEXT FK` | Учасник-отримувач (унікальний у межах події) |

### `messages`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | UUID |
| `eventId` | `TEXT FK` | Посилання на `events.id` |
| `assignmentId` | `TEXT FK` | Посилання на пару `assignments.id` (одна гілка чату = одна пара Санта↔Отримувач) |
| `senderRole` | `TEXT` | `'santa'` \| `'recipient'` |
| `content` | `TEXT` | Текст повідомлення |
| `createdAt` | `INTEGER` | Timestamp |

### `wishlist_items`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | Короткий hex-ідентифікатор (16 символів — вміщується в 64-байтний `callback_data` Telegram) |
| `telegramUserId` | `TEXT NULL` | Власник позиції в Telegram (для «Загального вішліста») |
| `participantId` | `TEXT FK NULL` | Власник локальної позиції для PIN-учасників без Telegram (`ON DELETE CASCADE`) |
| `url` | `TEXT NULL` | Нормалізоване посилання на товар (`null` для текстових побажань) |
| `title` | `TEXT` | Назва товару або текст побажання |
| `imageUrl` | `TEXT NULL` | URL прев'ю-зображення з OpenGraph/JSON-LD |
| `priceAmount` | `REAL NULL` | Розпарсена числова ціна |
| `priceCurrency` | `TEXT NULL` | Код валюти (`UAH`, `USD`, `EUR`, `PLN`, `GBP`) |
| `priceText` | `TEXT NULL` | Текстове відображення ціни (напр. `450 грн`) |
| `comment` | `TEXT` | Коментар користувача (розмір, колір тощо) |
| `createdAt` | `INTEGER` | Timestamp створення |
| `updatedAt` | `INTEGER` | Timestamp останнього оновлення |

### `event_wishlist_items`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | UUID |
| `eventId` | `TEXT FK` | Посилання на `events.id` (`ON DELETE CASCADE`) |
| `participantId` | `TEXT FK` | Посилання на `participants.id` (`ON DELETE CASCADE`) |
| `itemId` | `TEXT FK` | Посилання на `wishlist_items.id` (`ON DELETE CASCADE`) |
| `createdAt` | `INTEGER` | Timestamp прив'язки |

*(Унікальний індекс `(participantId, itemId)` гарантує відсутність дублікатів у межах події.)*

### `bot_users`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `telegramUserId` | `TEXT PK` | Telegram ID користувача |
| `updatesOptIn` | `INTEGER` | `1` — підписаний на новини про оновлення, `0` — відписаний або заблокував бота |
| `createdAt` | `INTEGER` | Timestamp першої появи |
| `lastSeenAt` | `INTEGER` | Timestamp останньої взаємодії з ботом |

### `announcements`
| Поле | Тип | Опис |
| :--- | :--- | :--- |
| `id` | `TEXT PK` | Короткий hex-ідентифікатор чернетки/розсилки |
| `releaseId` | `TEXT NULL` | ID релізу з `changelog.ts` (якщо розсилка сформована з нього) |
| `text` | `TEXT` | HTML-текст розсилки |
| `createdByTelegramUserId` | `TEXT` | Telegram ID адміністратора, який створив чернетку |
| `status` | `TEXT` | `'DRAFT'` \| `'SENT'` \| `'CANCELLED'` |
| `sentCount` | `INTEGER` | Кількість успішно доставлених повідомлень |
| `failedCount` | `INTEGER` | Кількість помилок доставки / заблокованих користувачів |
| `createdAt` | `INTEGER` | Timestamp створення |
| `sentAt` | `INTEGER NULL` | Timestamp відправки |

---

## 4. API-ендпоінти

### Події та організатор
- `POST /api/events` — створення події, повертає `slug` та `adminToken` (і при наявності `initData` надсилає посилання організатору в Telegram-чат).
- `POST /api/events/mine` — за валідним `initData` повертає список подій, створених користувачем, і подій, де він бере участь.
- `POST /api/telegram/webhook` — Telegram Bot webhook (`/start`, `/events`, `/wishlist`, `/updates`, `/announce` для `OWNER_TELEGRAM_USER_ID`, збереження посилань на товари та текстових побажань, inline-перемикачі подій `wt:<itemId>:<eventId>`, видалення `wd:<itemId>`, підписка `updates_on`/`updates_off` та розсилка `ann_send:`/`ann_cancel:`), захищений `X-Telegram-Bot-Api-Secret-Token`.
- `GET /api/events/[slug]` — публічні дані події + список учасників (лише `id`, `name`, `hasPin`, `hasWishlist` — без секретів).
- `PATCH /api/events/[slug]/admin` — оновлення деталей події (потрібен `adminToken`).
- `POST /api/events/[slug]/participants` — додавання учасника (організатором або самореєстрація, якщо `allowSelfRegister=1` і `status='OPEN'`).
- `DELETE /api/events/[slug]/participants/[participantId]` — видалення учасника організатором (коли `status='OPEN'`).
- `POST /api/events/[slug]/exclusions` — додавання/видалення виключення організатором.
- `POST /api/events/[slug]/draw` — запуск жеребкування (або `DELETE` для скидання результатів).

### Учасник, вішліст та чат
- `POST /api/events/[slug]/auth` — вхід учасника: вибір `participantId` + `pin` (якщо `pinHash === null`, встановлює новий PIN; інакше перевіряє). Встановлює підписану `httpOnly` cookie сесії.
- `POST /api/events/[slug]/auth/telegram` — перевірка `Telegram.WebApp.initData` (HMAC-SHA256 через `TELEGRAM_BOT_TOKEN`), автоматичний вхід за `telegramUserId`, прив'язка існуючого профілю або самореєстрація з Telegram.
- `GET /api/events/[slug]/me` — повертає профіль поточного авторизованого учасника, його текстовий вішліст і структуровані `wishlistItems`, призначеного отримувача (якщо `status='DRAWN'` або `'COMPLETED'`) та його вішліст.
- `PATCH /api/events/[slug]/me/wishlist` — оновлення текстового вішліста.
- `GET /api/events/[slug]/me/wishlist/items` — список структурованих позицій у події + доступні позиції із «Загального вішліста» (для Telegram-учасників).
- `POST /api/events/[slug]/me/wishlist/items` — додавання нового товару за URL/текстом (з автопарсингом) або прив'язка існуючого `itemId` із загального списку; тригерить сповіщення Санті у `DRAWN`-події.
- `PATCH /api/events/[slug]/me/wishlist/items/[itemId]` — редагування назви, ціни та коментаря позиції.
- `DELETE /api/events/[slug]/me/wishlist/items/[itemId]` — відкріплення позиції від події (для PIN-локальних позицій — повне видалення).
- `GET /api/wishlist` — заголовок `x-telegram-init-data`; повертає всі позиції «Загального вішліста» користувача та його активні події.
- `POST /api/wishlist` — додавання товару за URL (з автопарсингом і дедуплікацією) або текстом до «Загального вішліста».
- `PATCH /api/wishlist/[itemId]` — редагування позиції або перемикання прив'язки до події (`toggleEventId`).
- `DELETE /api/wishlist/[itemId]` — повне видалення позиції з особистої бібліотеки та всіх подій.
- `POST /api/events/[slug]/logout` — вихід із сесії учасника.
- `GET /api/events/[slug]/chat?thread=as_santa|as_recipient` — отримання повідомлень відповідної анонімної гілки.
- `POST /api/events/[slug]/chat` — надсилання повідомлення в анонімну гілку (`thread: 'as_santa' | 'as_recipient'`, `content`).

---

## 5. Інтеграція з Telegram Mini App (на майбутнє)
1. **Точка входу:** `src/lib/platform.ts` інкапсулює перевірку середовища (`typeof window !== 'undefined' && window.Telegram?.WebApp`).
2. **Deep-linking:** параметр `tgWebAppStartParam` або `?event=[slug]` автоматично спрямовуватиме на `/event/[slug]`.
3. **Авторизація:** при підключенні бота можна додати ендпоінт `POST /api/events/[slug]/auth/telegram`, який перевіряє криптографічний підпис `initData` через Bot Token та прив'язує/знаходить запис за `telegramUserId`.
