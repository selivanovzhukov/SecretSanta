import { uk, type Dictionary } from "./uk";

export type Locale = "uk";

const dictionaries: Record<Locale, Dictionary> = {
  uk,
};

export function getDictionary(locale: Locale = "uk"): Dictionary {
  return dictionaries[locale] ?? uk;
}
