// Three kinds of date values, deliberately kept apart:
//
//   date-only        "2026-03-14"            A calendar day (birthday, due date). No time zone. Never
//                                            convert it to a timestamp: "2026-03-14T00:00:00Z" is
//                                            March 13 west of UTC.
//   local date-time  "2026-03-14T09:30"      What `<input type="datetime-local">` produces: a wall
//                                            clock reading in the user's current time zone.
//   UTC timestamp    "2026-03-14T08:30:00.000Z"  An instant. Store and send instants in this form.
//
// Date-only values travel as `YYYY-MM-DD` strings. They become `Date` objects only to talk to a date
// picker, and then always at local midnight (`fromDateOnly`), never through `new Date("2026-03-14")`,
// which the specification parses as UTC midnight.
import { format, type Locale } from "date-fns";

/** A calendar date in `YYYY-MM-DD` form, validated with `isDateOnly`. */
export type DateOnly = string;

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function readParts(value: string): [year: number, month: number, day: number] | undefined {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    return undefined;
  }
  return [year, month, day];
}

/** True for an existing calendar day in `YYYY-MM-DD` form (`2026-02-30` is rejected). */
export function isDateOnly(value: unknown): value is DateOnly {
  return typeof value === "string" && readParts(value) !== undefined;
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

/** The calendar day a `Date` shows in the runtime's local time zone. */
export function toDateOnly(date: Date): DateOnly {
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid date.");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of a date-only value, for date pickers and formatting. */
export function fromDateOnly(value: DateOnly): Date {
  const parts = readParts(value);
  if (parts === undefined) throw new RangeError("Expected a YYYY-MM-DD calendar date.");
  const [year, month, day] = parts;
  const date = new Date(2000, month - 1, day);
  // `setFullYear` keeps years 1-99 literal (the constructor maps them to 1901-1999).
  date.setFullYear(year);
  return date;
}

/**
 * UTC midnight of a date-only value, for `Intl` formatters pinned to `timeZone: "UTC"` (the
 * `dateOnly` format of next-intl). With the formatter in UTC, the same calendar day prints on the
 * server and in every browser, whatever their time zones. Never format it in a local time zone.
 */
export function dateOnlyToUtcDate(value: DateOnly): Date {
  const parts = readParts(value);
  if (parts === undefined) throw new RangeError("Expected a YYYY-MM-DD calendar date.");
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(2000, month - 1, day));
  date.setUTCFullYear(year);
  return date;
}

/** Negative, zero, or positive like `Array.prototype.sort` comparators. */
export function compareDateOnly(a: DateOnly, b: DateOnly): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Today's calendar day in the runtime's local time zone. */
export function todayDateOnly(now: Date = new Date()): DateOnly {
  return toDateOnly(now);
}

export interface FormatDateOnlyOptions {
  /** A date-fns locale. Locale selection belongs to the i18n layer; the default is `en-US`. */
  readonly locale?: Locale;
}

/** Formats a date-only value with a date-fns pattern (default `PP`, for example "Mar 14, 2026"). */
export function formatDateOnly(
  value: DateOnly,
  pattern = "PP",
  options: FormatDateOnlyOptions = {},
): string {
  return format(fromDateOnly(value), pattern, options.locale ? { locale: options.locale } : {});
}

/**
 * Converts a `datetime-local` reading (`YYYY-MM-DDTHH:mm[:ss]`) into a UTC ISO timestamp, using the
 * runtime's current time zone. Call it in the browser, where that zone is the user's.
 */
export function localDateTimeToUtc(value: string): string {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value);
  if (match === null || !isDateOnly(value.slice(0, 10))) {
    throw new RangeError("Expected a YYYY-MM-DDTHH:mm local date-time.");
  }
  const hours = Number(match[4]);
  const minutes = Number(match[5]);
  const seconds = Number(match[6] ?? "0");
  if (hours > 23 || minutes > 59 || seconds > 59) {
    throw new RangeError("Expected a YYYY-MM-DDTHH:mm local date-time.");
  }
  const date = fromDateOnly(value.slice(0, 10));
  date.setHours(hours, minutes, seconds, 0);
  return date.toISOString();
}

/** Converts a UTC ISO timestamp into a `datetime-local` value in the runtime's time zone. */
export function utcToLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    throw new RangeError("Expected an ISO timestamp with a UTC designator or offset.");
  }
  return `${toDateOnly(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
