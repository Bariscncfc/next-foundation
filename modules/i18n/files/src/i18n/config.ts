// Single source of truth for the supported locales. Everything else (routing, Proxy, metadata,
// sitemap, language switcher, date-picker locales) derives from this file, so adding a language
// starts here. The module has no dependencies and is safe to import from any environment.

/** Supported locales as BCP 47 language tags. The first entry is not special; see `defaultLocale`. */
export const locales = ["en", "tr"] as const;

export type Locale = (typeof locales)[number];

/** Used when no locale can be detected and as the `x-default` language of hreflang links. */
export const defaultLocale: Locale = "en";

/**
 * Whether the Proxy picks the initial locale from the `NEXT_LOCALE` cookie and the
 * `Accept-Language` header for unprefixed URLs (`/`, `/products`). When `false`, unprefixed URLs
 * always redirect to `defaultLocale`.
 */
export const localeDetection = true;

/**
 * Time zone used to format dates and times on the server and in the browser. One explicit zone keeps
 * server-rendered and hydrated output identical; pass `timeZone` to a single format call to show a
 * different zone. Date-only values (`YYYY-MM-DD`) are formatted in UTC regardless (see `formats.ts`).
 */
export const defaultTimeZone = "UTC";

export type TextDirection = "ltr" | "rtl";

export interface LocaleDefinition {
  /** The language's name in that language, shown in the language switcher. */
  readonly nativeName: string;
  /** The language's English name, for logs and documentation. */
  readonly englishName: string;
  readonly direction: TextDirection;
  /** `og:locale` value (`language_TERRITORY`). Change it when the site targets another region. */
  readonly openGraphLocale: string;
}

export const localeDefinitions: Readonly<Record<Locale, LocaleDefinition>> = {
  en: { nativeName: "English", englishName: "English", direction: "ltr", openGraphLocale: "en_US" },
  tr: { nativeName: "Türkçe", englishName: "Turkish", direction: "ltr", openGraphLocale: "tr_TR" },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

export function getLocaleDirection(locale: Locale): TextDirection {
  return localeDefinitions[locale].direction;
}
