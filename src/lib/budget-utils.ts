export function normalizeCurrency(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (
    s === "uah" ||
    s === "₴" ||
    s.startsWith("грн") ||
    s === "грн." ||
    s === "hrn"
  ) {
    return "UAH";
  }
  if (s === "usd" || s === "$" || s.startsWith("дол")) return "USD";
  if (s === "eur" || s === "€" || s.startsWith("євр")) return "EUR";
  if (s === "pln" || s === "zł" || s === "zl") return "PLN";
  if (s === "gbp" || s === "£") return "GBP";
  if (/^[a-z]{3}$/i.test(s)) return s.toUpperCase();
  return null;
}

export function formatPriceDisplay(
  amount: number | null | undefined,
  currency: string | null | undefined,
  fallbackText?: string | null
): string | null {
  if (typeof amount === "number" && Number.isFinite(amount) && amount > 0) {
    const rounded = Number.isInteger(amount)
      ? amount.toLocaleString("uk-UA")
      : amount.toLocaleString("uk-UA", {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        });
    const cur = normalizeCurrency(currency);
    if (cur === "UAH") return `${rounded} грн`;
    if (cur === "USD") return `$${rounded}`;
    if (cur === "EUR") return `€${rounded}`;
    if (cur === "GBP") return `£${rounded}`;
    if (cur === "PLN") return `${rounded} zł`;
    if (cur) return `${rounded} ${cur}`;
    return rounded;
  }
  const trimmed = fallbackText?.trim();
  return trimmed ? trimmed.slice(0, 60) : null;
}

export function parseNumericAmount(raw: string): number | null {
  const cleaned = raw
    .replace(/[\u00A0\s']/g, "")
    .replace(/,(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function parsePriceText(
  text: string
): { amount: number; currency: string | null } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const numberMatch = trimmed.match(/\d[\d\s\u00A0']*(?:[.,]\d{1,2})?/);
  if (!numberMatch) return null;

  const amount = parseNumericAmount(numberMatch[0]);
  if (amount === null) return null;

  const currencyMatch = trimmed.match(
    /(?:₴|\$|€|£|zł|грн\.?|uah|usd|eur|pln|gbp|дол\w*|євр\w*)/i
  );
  const currency = normalizeCurrency(currencyMatch?.[0]);
  return { amount, currency };
}

export function parseBudgetUpperBound(
  budget: string
): { maxAmount: number; currency: string | null } | null {
  const trimmed = budget.trim();
  if (!trimmed) return null;

  const matches = trimmed.match(/\d[\d\s\u00A0']*(?:[.,]\d{1,2})?/g);
  if (!matches || matches.length === 0) return null;

  const amounts = matches
    .map((m) => parseNumericAmount(m))
    .filter((n): n is number => n !== null);
  if (amounts.length === 0) return null;

  const maxAmount = Math.max(...amounts);
  const currencyMatch = trimmed.match(
    /(?:₴|\$|€|£|zł|грн\.?|uah|usd|eur|pln|gbp|дол\w*|євр\w*)/i
  );
  const currency = normalizeCurrency(currencyMatch?.[0]);
  return { maxAmount, currency };
}

export function isPriceOverBudget(
  itemPrice: {
    amount: number | null | undefined;
    currency: string | null | undefined;
  },
  budgetText: string | null | undefined
): boolean {
  if (
    typeof itemPrice.amount !== "number" ||
    !Number.isFinite(itemPrice.amount) ||
    itemPrice.amount <= 0
  ) {
    return false;
  }
  if (!budgetText?.trim()) return false;

  const budget = parseBudgetUpperBound(budgetText);
  if (!budget) return false;

  const itemCur = normalizeCurrency(itemPrice.currency);
  const budgetCur = budget.currency;

  const compatible =
    itemCur === budgetCur ||
    (itemCur === null && budgetCur === "UAH") ||
    (itemCur === "UAH" && budgetCur === null);

  if (!compatible) return false;
  return itemPrice.amount > budget.maxAmount;
}
