import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTelegramInitData } from "../telegram";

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
