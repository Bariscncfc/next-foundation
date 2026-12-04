import "server-only";

import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";

import { isLocale, type Locale } from "./config";

/**
 * `params` of a route under `[locale]`, plus its own dynamic segments:
 * `{ params }: { params: LocaleParams<{ slug: string }> }`. Route files declare their props
 * explicitly because the generated `PageProps` / `LayoutProps` globals exist only after
 * `next typegen`, and lint runs before it on a fresh checkout.
 */
export type LocaleParams<
  TSegments extends Record<string, string | string[]> = Record<never, never>,
> = Promise<{ locale: string } & TSegments>;

/**
 * Validates the `[locale]` route parameter and enables static rendering for the segment. Call it at
 * the top of every localized layout and page (before any translation call); unsupported locales
 * render the not-found page.
 */
export async function resolveRequestLocale(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return locale;
}
