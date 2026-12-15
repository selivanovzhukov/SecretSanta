import { describe, expect, it } from "vitest";
import {
  extractUrlsAndComment,
  isBlockedHostname,
  isPriceOverBudget,
  normalizeProductUrl,
  parseBudgetUpperBound,
  parsePriceText,
  parseProductHtml,
} from "../link-preview";

describe("extractUrlsAndComment", () => {
  it("extracts a single URL and preserves surrounding text as comment", () => {
    const res = extractUrlsAndComment(
      "Хочу цю чашку https://rozetka.com.ua/mug/p123/?utm_source=tg розмір M, чорний"
    );
    expect(res.urls).toEqual(["https://rozetka.com.ua/mug/p123/"]);
    expect(res.comment).toBe("Хочу цю чашку розмір M, чорний");
  });

  it("extracts up to 5 unique URLs and trims trailing punctuation", () => {
    const res = extractUrlsAndComment(
      "https://a.com/1, https://a.com/2! https://a.com/1 https://a.com/3) https://a.com/4. https://a.com/5 https://a.com/6"
    );
    expect(res.urls).toEqual([
      "https://a.com/1",
      "https://a.com/2",
      "https://a.com/3",
      "https://a.com/4",
      "https://a.com/5",
    ]);
  });

  it("returns empty urls for plain text", () => {
    const res = extractUrlsAndComment("Теплі шкарпетки 42 розміру");
    expect(res.urls).toEqual([]);
    expect(res.comment).toBe("Теплі шкарпетки 42 розміру");
  });
});

describe("normalizeProductUrl & SSRF host check", () => {
  it("strips tracking parameters while keeping product query params", () => {
    expect(
      normalizeProductUrl(
        "https://shop.example/item?id=42&utm_medium=social&fbclid=abc"
      )
    ).toBe("https://shop.example/item?id=42");
  });

  it("rejects non-http(s) protocols", () => {
    expect(normalizeProductUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeProductUrl("file:///etc/passwd")).toBeNull();
  });

  it("blocks private and local hostnames", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("127.0.0.1")).toBe(true);
    expect(isBlockedHostname("192.168.1.5")).toBe(true);
    expect(isBlockedHostname("10.0.0.2")).toBe(true);
    expect(isBlockedHostname("169.254.169.254")).toBe(true);
    expect(isBlockedHostname("::1")).toBe(true);
    expect(isBlockedHostname("rozetka.com.ua")).toBe(false);
  });
});

describe("parseProductHtml", () => {
  it("extracts title, image, and price from JSON-LD and OpenGraph", () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Керамічна чашка &quot;Санта&quot;" />
          <meta property="og:image" content="/images/mug.jpg" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Product",
              "name": "Fallback Name",
              "offers": {
                "@type": "Offer",
                "price": "450",
                "priceCurrency": "UAH"
              }
            }
          </script>
        </head>
      </html>
    `;
    const res = parseProductHtml(html, "https://shop.ua/mug");
    expect(res.title).toBe('Керамічна чашка "Санта"');
    expect(res.imageUrl).toBe("https://shop.ua/images/mug.jpg");
    expect(res.priceAmount).toBe(450);
    expect(res.priceCurrency).toBe("UAH");
    expect(res.priceText).toBe("450 грн");
  });

  it("falls back to meta price tags when JSON-LD is absent", () => {
    const html = `
      <html>
        <head>
          <title>Nice Book | Store</title>
          <meta property="product:price:amount" content="19.99" />
          <meta property="product:price:currency" content="USD" />
        </head>
      </html>
    `;
    const res = parseProductHtml(html, "https://books.example/1");
    expect(res.title).toBe("Nice Book | Store");
    expect(res.priceAmount).toBe(19.99);
    expect(res.priceCurrency).toBe("USD");
    expect(res.priceText).toContain("$");
  });
});

describe("price & budget comparison", () => {
  it("parses budget ranges and currencies", () => {
    expect(parseBudgetUpperBound("500-1000 грн")).toEqual({
      maxAmount: 1000,
      currency: "UAH",
    });
    expect(parseBudgetUpperBound("до $25")).toEqual({
      maxAmount: 25,
      currency: "USD",
    });
    expect(parsePriceText("1 250 ₴")).toEqual({
      amount: 1250,
      currency: "UAH",
    });
  });

  it("flags over-budget items only when currencies are compatible", () => {
    expect(
      isPriceOverBudget({ amount: 650, currency: "UAH" }, "до 500 грн")
    ).toBe(true);
    expect(
      isPriceOverBudget({ amount: 450, currency: "UAH" }, "до 500 грн")
    ).toBe(false);
    expect(
      isPriceOverBudget({ amount: 650, currency: "UAH" }, "500")
    ).toBe(true);
    // Different currencies -> do not falsely compare
    expect(
      isPriceOverBudget({ amount: 50, currency: "USD" }, "500 грн")
    ).toBe(false);
    expect(
      isPriceOverBudget({ amount: 30, currency: "USD" }, "до $20")
    ).toBe(true);
  });
});
