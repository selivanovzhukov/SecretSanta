import { describe, expect, it } from "vitest";
import {
  CHANGELOG_ENTRIES,
  formatReleaseForTelegramHtml,
  LATEST_CHANGELOG_ID,
} from "../changelog";

describe("changelog", () => {
  it("has non-empty entries with unique IDs and latest ID pointing to first entry", () => {
    expect(CHANGELOG_ENTRIES.length).toBeGreaterThan(0);
    expect(LATEST_CHANGELOG_ID).toBe(CHANGELOG_ENTRIES[0].id);
    const ids = new Set(CHANGELOG_ENTRIES.map((e) => e.id));
    expect(ids.size).toBe(CHANGELOG_ENTRIES.length);
  });

  it("formats a release cleanly for Telegram HTML and escapes special chars", () => {
    const html = formatReleaseForTelegramHtml({
      id: "test-1",
      date: "15 грудня 2026",
      title: "Нові <теги> & фічі",
      items: ["Пункт 1 <ok>", "Пункт 2 & 3"],
    });
    expect(html).toContain("Нові &lt;теги&gt; &amp; фічі");
    expect(html).toContain("• Пункт 1 &lt;ok&gt;");
    expect(html).toContain("• Пункт 2 &amp; 3");
  });
});
