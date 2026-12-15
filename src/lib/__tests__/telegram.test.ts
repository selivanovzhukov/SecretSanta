import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildChatNotificationTelegramPayload,
  buildWishlistUpdatedTelegramPayload,
  isWithinNotificationCooldown,
  NOTIFICATION_COOLDOWN_MS,
  verifyTelegramInitData,
} from "../telegram";

function buildSignedInitData(
  fields: Record<string, string>,
  botToken: string
): string {
  const pairs = Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .sort();
  const dataCheckString = pairs.join("\n");
  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();
  const hash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const params = new URLSearchParams(fields);
  params.set("hash", hash);
  return params.toString();
}

describe("verifyTelegramInitData", () => {
  const botToken = "123456:TEST-BOT-TOKEN";
  const now = 1_750_000_000;

  it("verifies valid signed initData", () => {
    const initData = buildSignedInitData(
      {
        auth_date: String(now - 60),
        query_id: "AAEAAAE",
        user: JSON.stringify({ id: 42, first_name: "Іван", last_name: "Петренко" }),
        start_param: "winter-2026",
      },
      botToken
    );

    const verified = verifyTelegramInitData(initData, botToken, now);
    expect(verified).not.toBeNull();
    expect(verified?.user.id).toBe(42);
    expect(verified?.user.first_name).toBe("Іван");
    expect(verified?.startParam).toBe("winter-2026");
  });

  it("rejects tampered initData", () => {
    const initData = buildSignedInitData(
      {
        auth_date: String(now - 60),
        user: JSON.stringify({ id: 42, first_name: "Іван" }),
      },
      botToken
    );

    const tampered = initData.replace("42", "99");
    expect(verifyTelegramInitData(tampered, botToken, now)).toBeNull();
  });

  it("rejects expired auth_date", () => {
    const initData = buildSignedInitData(
      {
        auth_date: String(now - 60 * 60 * 25),
        user: JSON.stringify({ id: 42, first_name: "Іван" }),
      },
      botToken
    );

    expect(verifyTelegramInitData(initData, botToken, now)).toBeNull();
  });
});

describe("isWithinNotificationCooldown", () => {
  const now = 1_750_000_000_000;

  it("returns false when never notified", () => {
    expect(isWithinNotificationCooldown(null, now)).toBe(false);
    expect(isWithinNotificationCooldown(undefined, now)).toBe(false);
  });

  it("returns true within cooldown window and false once elapsed", () => {
    expect(
      isWithinNotificationCooldown(now - NOTIFICATION_COOLDOWN_MS + 1000, now)
    ).toBe(true);
    expect(
      isWithinNotificationCooldown(now - NOTIFICATION_COOLDOWN_MS, now)
    ).toBe(false);
  });
});

describe("Telegram notification payloads", () => {
  it("builds spoiler-free chat payload from Santa to Recipient with deep-link", () => {
    const payload = buildChatNotificationTelegramPayload({
      eventTitle: "Офіс <2026> & Ко",
      slug: "office-2026",
      senderRole: "santa",
      baseUrl: "https://santa.example.com",
    });

    expect(payload.text).toContain("Таємного Санти");
    expect(payload.text).toContain("Офіс &lt;2026&gt; &amp; Ко");
    expect(payload.inlineKeyboard?.[0]?.[0]?.web_app?.url).toBe(
      "https://santa.example.com/event/office-2026?chat=as_recipient#chat"
    );
  });

  it("builds spoiler-free chat payload from Recipient to Santa with deep-link", () => {
    const payload = buildChatNotificationTelegramPayload({
      eventTitle: "Друзі",
      slug: "friends",
      senderRole: "recipient",
      baseUrl: "https://santa.example.com",
    });

    expect(payload.text).toContain("вашого отримувача");
    expect(payload.inlineKeyboard?.[0]?.[0]?.web_app?.url).toBe(
      "https://santa.example.com/event/friends?chat=as_santa#chat"
    );
  });

  it("builds spoiler-free wishlist update payload with deep-link", () => {
    const payload = buildWishlistUpdatedTelegramPayload({
      eventTitle: "Сім'я",
      slug: "family",
      baseUrl: "https://santa.example.com",
    });

    expect(payload.text).toContain("оновив вішліст");
    expect(payload.text).toContain("Сім'я");
    expect(payload.inlineKeyboard?.[0]?.[0]?.web_app?.url).toBe(
      "https://santa.example.com/event/family?focus=wishlist#recipient-wishlist"
    );
  });

  it("omits web_app button on non-HTTPS baseUrl", () => {
    const payload = buildWishlistUpdatedTelegramPayload({
      eventTitle: "Local",
      slug: "local",
      baseUrl: "http://localhost:3000",
    });

    expect(payload.inlineKeyboard).toBeUndefined();
  });
});
