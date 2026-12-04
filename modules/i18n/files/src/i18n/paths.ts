// Pure locale-prefix helpers for code that works with raw pathnames outside React: the Proxy, the
// SEO bridge, and redirect targets. They follow the `localePrefix: "always"` strategy of
// `routing.ts` (`/` becomes `/en`, `/products` becomes `/en/products`). In components, prefer the
// navigation APIs in `navigation.ts`.
import { isLocale, type Locale, locales } from "./config";

export interface LocalizedPathname {
  /** The locale prefix, or `undefined` when the pathname does not start with a supported locale. */
  readonly locale: Locale | undefined;
  /** The pathname without the locale prefix (`/en/products` gives `/products`, `/en` gives `/`). */
  readonly pathname: string;
}

/** Splits `/tr/products` into `{ locale: "tr", pathname: "/products" }`. */
export function splitLocaleFromPathname(pathname: string): LocalizedPathname {
  const [, first = "", ...rest] = pathname.split("/");
  if (!isLocale(first)) return { locale: undefined, pathname };
  const remainder = rest.join("/");
  return { locale: first, pathname: remainder === "" ? "/" : `/${remainder}` };
}

/**
 * Prefixes an internal pathname with a locale: `/products?page=2#top` becomes
 * `/tr/products?page=2#top`. A pathname that already carries a supported locale is re-prefixed
 * instead of prefixed twice.
 */
export function localizePathname(pathname: string, locale: Locale): string {
  const match = /^([^?#]*)(.*)$/.exec(pathname);
  const path = match?.[1] || "/";
  const suffix = match?.[2] ?? "";
  const logical = splitLocaleFromPathname(path.startsWith("/") ? path : `/${path}`).pathname;
  return `/${locale}${logical === "/" ? "" : logical}${suffix}`;
}

/** The pathname in every supported locale, for example to block localized login paths. */
export function localizePathnameForAllLocales(pathname: string): string[] {
  return locales.map((locale) => localizePathname(pathname, locale));
}
