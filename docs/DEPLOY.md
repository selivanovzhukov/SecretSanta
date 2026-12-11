# Інструкція з деплою (Vercel + Turso + Telegram Mini App)

## 1. Налаштування бази даних у Turso (безкоштовно)
1. Зареєструйтесь на [turso.tech](https://turso.tech) (можна через GitHub, картка не потрібна).
2. Створіть нову базу даних (наприклад, `secret-santa`, регіон — найближчий до Європи, наприклад `aws-eu-central-1` або `fra`).
3. У панелі бази даних скопіюйте:
   - **Database URL** (`libsql://secret-santa-....turso.io`) → це буде `DATABASE_URL`.
   - Натисніть **Create Token** (Read & Write) → це буде `DATABASE_AUTH_TOKEN`.

> Таблиці створяться автоматично при першому запиті до застосунку.

---

## 2. Створення бота та Mini App у Telegram (`@BotFather`)
1. Відкрийте `@BotFather` у Telegram і виконайте `/newbot`.
   - Задайте ім'я та username бота (наприклад, `my_secret_santa_bot`).
   - Збережіть виданий токен → це буде `TELEGRAM_BOT_TOKEN`.
2. Після деплою на Vercel (крок 3) поверніться в `@BotFather`:
   - Виконайте `/newapp`, оберіть свого бота, вкажіть назву, опис, іконку та **Web App URL** (ваш HTTPS URL з Vercel, наприклад `https://secret-santa-xyz.vercel.app`).
   - Задайте short name застосунку (наприклад, `app`).
   - Отримане посилання виду `https://t.me/my_secret_santa_bot/app` → це буде `NEXT_PUBLIC_TELEGRAM_APP_URL`.

---

## 3. Деплой на Vercel (безкоштовно)
1. Запуште проєкт у свій GitHub-репозиторій (переконайтеся, що `.env` і `data/` у `.gitignore`).
2. Зайдіть на [vercel.com](https://vercel.com) → **Add New Project** → імпортуйте репозиторій.
3. У розділі **Environment Variables** додайте змінні:
   - `DATABASE_URL` — URL вашої БД у Turso
   - `DATABASE_AUTH_TOKEN` — токен БД у Turso
   - `SESSION_SECRET` — випадковий довгий рядок (наприклад, 64 hex-символи)
   - `TELEGRAM_BOT_TOKEN` — токен бота від `@BotFather`
   - `NEXT_PUBLIC_TELEGRAM_APP_URL` — посилання виду `https://t.me/<your_bot>/<app_short_name>` (додайте після створення `/newapp` і зробіть Redeploy)
4. Натисніть **Deploy**.

---

## 4. Як працюватиме застосунок після деплою
- **У звичайному браузері:** усе працює по HTTPS (включно з кнопками «Копіювати») через вхід за PIN-кодом.
- **У Telegram Mini App:**
  - Посилання виду `https://t.me/<your_bot>/<app>?startapp=<slug>` відкриває подію одразу всередині Telegram.
  - Застосунок перевіряє криптографічний підпис `initData` через `TELEGRAM_BOT_TOKEN` і прив'язує `telegramUserId` до учасника — при повторних відкриттях вхід відбувається автоматично без PIN-коду.
