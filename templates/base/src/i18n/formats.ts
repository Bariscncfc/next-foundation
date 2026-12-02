import type { Formats } from "next-intl";

/**
 * Named formats shared by the server and the browser: `format.dateTime(date, "medium")`,
 * `format.number(0.42, "percent")`, or `{value, date, medium}` in a message.
 *
 * - `dateOnly` formats calendar dates (`YYYY-MM-DD`) in UTC. Pass them through
 *   `dateOnlyToUtcDate` from `@/utils/dates` so a due date never shifts by a day.
 * - Currency has no named format on purpose: always pass the ISO 4217 code of the amount
 *   (`{ style: "currency", currency: "EUR" }`). Changing the locale changes the presentation, never
 *   the currency.
 */
export const formats = {
  dateTime: {
    medium: { dateStyle: "medium" },
    long: { dateStyle: "long" },
    dateTime: { dateStyle: "medium", timeStyle: "short" },
    dateOnly: { dateStyle: "medium", timeZone: "UTC" },
  },
  number: {
    decimal: { maximumFractionDigits: 2 },
    percent: { style: "percent", maximumFractionDigits: 1 },
    compact: { notation: "compact" },
  },
  list: {
    and: { style: "long", type: "conjunction" },
  },
} satisfies Formats;
