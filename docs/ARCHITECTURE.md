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
│   │       └── events/         # REST API роути
│   ├── db/
│   │   ├── schema.ts           # Drizzle ORM схема SQLite
│   │   └── index.ts            # Підключення до SQLite
│   ├── lib/
│   │   ├── draw.ts             # Алгоритм жеребкування з виключеннями
│   │   ├── auth.ts             # Хешування PIN, підпис/перевірка сесійних токенів
│   │   ├── platform.ts         # Абстракція платформи (Web / майбутній Telegram WebApp)
│   │   └── i18n/               # Словники локалізації (uk.ts, index.ts)
│   └── components/             # UI-компоненти (форми, картки, модалки, чат)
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

---

## 4. API-ендпоінти

### Події та організатор
- `POST /api/events` — створення події, повертає `slug` та `adminToken` (і при наявності `initData` надсилає посилання організатору в Telegram-чат).
- `POST /api/events/mine` — за валідним `initData` повертає список подій, створених користувачем, і подій, де він бере участь.
- `POST /api/telegram/webhook` — Telegram Bot webhook (`/start`, `/events`, кнопка «Мої події»), захищений `X-Telegram-Bot-Api-Secret-Token`.
- `GET /api/events/[slug]` — публічні дані події + список учасників (лише `id`, `name`, `hasPin`, `hasWishlist` — без секретів).
- `PATCH /api/events/[slug]/admin` — оновлення деталей події (потрібен `adminToken`).
- `POST /api/events/[slug]/participants` — додавання учасника (організатором або самореєстрація, якщо `allowSelfRegister=1` і `status='OPEN'`).
- `DELETE /api/events/[slug]/participants/[participantId]` — видалення учасника організатором (коли `status='OPEN'`).
- `POST /api/events/[slug]/exclusions` — додавання/видалення виключення організатором.
- `POST /api/events/[slug]/draw` — запуск жеребкування (або `DELETE` для скидання результатів).

### Учасник, вішліст та чат
- `POST /api/events/[slug]/auth` — вхід учасника: вибір `participantId` + `pin` (якщо `pinHash === null`, встановлює новий PIN; інакше перевіряє). Встановлює підписану `httpOnly` cookie сесії.
- `POST /api/events/[slug]/auth/telegram` — перевірка `Telegram.WebApp.initData` (HMAC-SHA256 через `TELEGRAM_BOT_TOKEN`), автоматичний вхід за `telegramUserId`, прив'язка існуючого профілю або самореєстрація з Telegram.
- `GET /api/events/[slug]/me` — повертає профіль поточного авторизованого учасника, його вішліст, призначеного отримувача (якщо `status='DRAWN'`) та вішліст отримувача.
- `PATCH /api/events/[slug]/me/wishlist` — оновлення власного вішліста.
- `POST /api/events/[slug]/logout` — вихід із сесії учасника.
- `GET /api/events/[slug]/chat?thread=as_santa|as_recipient` — отримання повідомлень відповідної анонімної гілки.
- `POST /api/events/[slug]/chat` — надсилання повідомлення в анонімну гілку (`thread: 'as_santa' | 'as_recipient'`, `content`).

---

## 5. Інтеграція з Telegram Mini App (на майбутнє)
1. **Точка входу:** `src/lib/platform.ts` інкапсулює перевірку середовища (`typeof window !== 'undefined' && window.Telegram?.WebApp`).
2. **Deep-linking:** параметр `tgWebAppStartParam` або `?event=[slug]` автоматично спрямовуватиме на `/event/[slug]`.
3. **Авторизація:** при підключенні бота можна додати ендпоінт `POST /api/events/[slug]/auth/telegram`, який перевіряє криптографічний підпис `initData` через Bot Token та прив'язує/знаходить запис за `telegramUserId`.
