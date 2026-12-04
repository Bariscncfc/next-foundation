import type { Locale as DateFnsLocale } from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import { tr } from "date-fns/locale/tr";

import type { Locale } from "./config";

/**
 * date-fns locales for the date pickers and `formatDateOnly` (month names, weekday order, the `PP`
 * pattern). Add an entry with each new locale; the type requires one per supported locale.
 */
export const dateFnsLocales: Readonly<Record<Locale, DateFnsLocale>> = { en: enUS, tr };

export function getDateFnsLocale(locale: Locale): DateFnsLocale {
  return dateFnsLocales[locale];
}
