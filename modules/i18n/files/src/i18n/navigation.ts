import { createNavigation } from "next-intl/navigation";

import { isExternalHref } from "@/utils/pathname";

import type { Locale } from "./config";
import { routing } from "./routing";

/**
 * Locale-aware wrappers around the Next.js navigation APIs. `Link`, `redirect`, `useRouter`, and
 * `getPathname` add the locale prefix (the current one unless `locale` is passed), and
 * `usePathname` returns the pathname without it. Use them instead of concatenating prefixes.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);

/**
 * The localized href for components that render a plain `next/link` (layouts, breadcrumbs,
 * navigation): `/settings` becomes `/tr/settings`. External URLs are returned unchanged.
 */
export function localizeHref(href: string, locale: Locale): string {
  if (isExternalHref(href) || !href.startsWith("/")) return href;
  return getPathname({ href, locale });
}
