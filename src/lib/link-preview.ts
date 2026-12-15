import dns from "node:dns/promises";
import net from "node:net";
import {
  formatPriceDisplay,
  isPriceOverBudget,
  normalizeCurrency,
  parseBudgetUpperBound,
  parseNumericAmount,
  parsePriceText,
} from "./budget-utils";

export {
  formatPriceDisplay,
  isPriceOverBudget,
  normalizeCurrency,
  parseBudgetUpperBound,
  parsePriceText,
};

export interface LinkPreviewResult {
  url: string;
  title: string;
  imageUrl: string | null;
  priceAmount: number | null;
  priceCurrency: string | null;
  priceText: string | null;
  fetched: boolean;
}

const MAX_URLS_PER_MESSAGE = 5;
const FETCH_TIMEOUT_MS = 4500;
const MAX_REDIRECTS = 4;
const MAX_HTML_BYTES = 512 * 1024;

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "igshid",
]);

export function normalizeProductUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  for (const key of [...parsed.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      parsed.searchParams.delete(key);
    }
  }

  return parsed.toString();
}

export function extractUrlsAndComment(text: string): {
  urls: string[];
  comment: string;
} {
  const urlRegex = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
  const rawMatches = text.match(urlRegex) ?? [];
  const seen = new Set<string>();
  const urls: string[] = [];

  let stripped = text;
  for (const raw of rawMatches) {
    // Trim common trailing punctuation attached to URLs in natural text
    const cleaned = raw.replace(/[.,!?;:)\]]+$/, "");
    stripped = stripped.replace(cleaned, " ");
    const normalized = normalizeProductUrl(cleaned);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      urls.push(normalized);
      if (urls.length >= MAX_URLS_PER_MESSAGE) break;
    }
  }

  const comment = stripped.replace(/\s+/g, " ").trim().slice(0, 500);
  return { urls, comment };
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb")
    ) {
      return true; // link-local
    }
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    }
    return false;
  }

  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!lower) return true;
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  if (net.isIP(lower)) {
    return isPrivateIp(lower);
  }
  return false;
}

async function isSafeRemoteUrl(url: URL): Promise<boolean> {
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (isBlockedHostname(url.hostname)) return false;

  try {
    const records = await dns.lookup(url.hostname, { all: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isPrivateIp(rec.address));
  } catch {
    return false;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

function extractMetaContent(html: string, keys: string[]): string | null {
  const keySet = new Set(keys.map((k) => k.toLowerCase()));
  const metaRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = metaRegex.exec(html)) !== null) {
    const tag = match[0];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(tag)) !== null) {
      const name = attrMatch[1].toLowerCase();
      const value = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? "";
      attrs[name] = value;
    }

    const prop = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase();
    if (prop && keySet.has(prop) && attrs.content) {
      const decoded = decodeHtmlEntities(attrs.content).trim();
      if (decoded) return decoded;
    }
  }
  return null;
}

function extractTitleTag(html: string): string | null {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!m) return null;
  const cleaned = decodeHtmlEntities(m[1]).replace(/\s+/g, " ").trim();
  return cleaned || null;
}

interface JsonLdProductInfo {
  title?: string;
  image?: string;
  priceAmount?: number;
  priceCurrency?: string;
}

function extractProductFromJsonLdNode(node: unknown): JsonLdProductInfo | null {
  if (!node || typeof node !== "object") return null;

  if (Array.isArray(node)) {
    for (const item of node) {
      const found = extractProductFromJsonLdNode(item);
      if (found) return found;
    }
    return null;
  }

  const obj = node as Record<string, unknown>;
  const rawType = obj["@type"];
  const types = Array.isArray(rawType) ? rawType : [rawType];
  const isProduct = types.some(
    (t) => typeof t === "string" && t.toLowerCase().includes("product")
  );

  if (isProduct) {
    const info: JsonLdProductInfo = {};
    if (typeof obj.name === "string" && obj.name.trim()) {
      info.title = decodeHtmlEntities(obj.name).trim();
    }

    if (typeof obj.image === "string") {
      info.image = obj.image.trim();
    } else if (Array.isArray(obj.image) && typeof obj.image[0] === "string") {
      info.image = obj.image[0].trim();
    } else if (
      obj.image &&
      typeof obj.image === "object" &&
      typeof (obj.image as Record<string, unknown>).url === "string"
    ) {
      info.image = String((obj.image as Record<string, unknown>).url).trim();
    }

    const offersRaw = obj.offers;
    const offerList = Array.isArray(offersRaw)
      ? offersRaw
      : offersRaw && typeof offersRaw === "object"
      ? [offersRaw]
      : [];

    for (const offer of offerList) {
      if (!offer || typeof offer !== "object") continue;
      const o = offer as Record<string, unknown>;
      const rawPrice = o.price ?? o.lowPrice;
      const parsedPrice =
        typeof rawPrice === "number"
          ? rawPrice
          : typeof rawPrice === "string"
          ? parseNumericAmount(rawPrice)
          : null;
      if (parsedPrice && parsedPrice > 0) {
        info.priceAmount = parsedPrice;
        if (typeof o.priceCurrency === "string") {
          info.priceCurrency = normalizeCurrency(o.priceCurrency) ?? undefined;
        }
        break;
      }
    }

    return info;
  }

  if (obj["@graph"]) {
    const found = extractProductFromJsonLdNode(obj["@graph"]);
    if (found) return found;
  }

  return null;
}

function extractJsonLdProduct(html: string): JsonLdProductInfo | null {
  const scriptRegex =
    /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1].trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const info = extractProductFromJsonLdNode(parsed);
      if (info) return info;
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function resolveHttpUrl(candidate: string | null | undefined, baseUrl: string): string | null {
  if (!candidate) return null;
  try {
    const resolved = new URL(candidate, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

export function parseProductHtml(html: string, finalUrl: string): LinkPreviewResult {
  const jsonLd = extractJsonLdProduct(html);

  const rawTitle =
    extractMetaContent(html, ["og:title", "twitter:title"]) ||
    jsonLd?.title ||
    extractTitleTag(html) ||
    new URL(finalUrl).hostname.replace(/^www\./, "");

  const title = rawTitle.replace(/\s+/g, " ").trim().slice(0, 180);

  const rawImage =
    extractMetaContent(html, ["og:image", "og:image:secure_url", "twitter:image"]) ||
    jsonLd?.image ||
    null;
  const imageUrl = resolveHttpUrl(rawImage, finalUrl);

  let priceAmount: number | null = jsonLd?.priceAmount ?? null;
  let priceCurrency: string | null = jsonLd?.priceCurrency ?? null;

  if (priceAmount === null) {
    const metaPrice = extractMetaContent(html, [
      "product:price:amount",
      "og:price:amount",
      "price",
    ]);
    if (metaPrice) {
      priceAmount = parseNumericAmount(metaPrice);
    }
  }

  if (!priceCurrency) {
    const metaCurrency = extractMetaContent(html, [
      "product:price:currency",
      "og:price:currency",
      "pricecurrency",
    ]);
    priceCurrency = normalizeCurrency(metaCurrency);
  }

  const priceText = formatPriceDisplay(priceAmount, priceCurrency);

  return {
    url: finalUrl,
    title,
    imageUrl,
    priceAmount,
    priceCurrency,
    priceText,
    fetched: true,
  };
}

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreviewResult> {
  const normalized = normalizeProductUrl(rawUrl) ?? rawUrl.trim();
  const fallbackHost = (() => {
    try {
      return new URL(normalized).hostname.replace(/^www\./, "");
    } catch {
      return normalized.slice(0, 80);
    }
  })();

  const fallback: LinkPreviewResult = {
    url: normalized,
    title: fallbackHost,
    imageUrl: null,
    priceAmount: null,
    priceCurrency: null,
    priceText: null,
    fetched: false,
  };

  let currentUrl: URL;
  try {
    currentUrl = new URL(normalized);
  } catch {
    return fallback;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const safe = await isSafeRemoteUrl(currentUrl);
      if (!safe) return fallback;

      const res = await fetch(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; SecretSantaWishlistBot/1.0; +https://t.me)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "uk-UA,uk;q=0.9,en-US;q=0.8,en;q=0.7",
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) return fallback;
        currentUrl = new URL(location, currentUrl);
        continue;
      }

      response = res;
      break;
    }

    if (!response || !response.ok) {
      return fallback;
    }

    const contentType = response.headers.get("content-type")?.toLowerCase() || "";
    if (
      contentType &&
      !contentType.includes("text/html") &&
      !contentType.includes("application/xhtml")
    ) {
      return fallback;
    }

    // Read up to MAX_HTML_BYTES safely
    const reader = response.body?.getReader();
    if (!reader) return fallback;

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (totalBytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        totalBytes += value.byteLength;
      }
    }
    reader.cancel().catch(() => {});

    const combined = Buffer.concat(chunks);
    const html = combined.toString("utf8");
    return parseProductHtml(html, normalized);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}
