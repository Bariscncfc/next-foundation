import { createNavigation } from "next-intl/navigation";

import type { BreadcrumbEntry, NavGroup, NavItem, NavLink } from "@/types/navigation";
import { isExternalHref } from "@/utils/navigation";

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

function localizeLink<TLink extends NavLink>(link: TLink, locale: Locale): TLink {
  return link.external ? link : { ...link, href: localizeHref(link.href, locale) };
}

function localizeItem(item: NavItem, locale: Locale): NavItem {
  const items = item.items?.map((child) => localizeLink(child, locale));
  const localized = item.href === undefined ? { ...item } : localizeLink(item, locale);
  return items === undefined ? localized : { ...localized, items };
}

/**
 * Localizes the hrefs of a locale-independent navigation definition. Layouts stay unaware of
 * locales: they receive final hrefs and compare them with the browser pathname.
 */
export function localizeNavGroups(groups: readonly NavGroup[], locale: Locale): NavGroup[] {
  return groups.map((group) => ({
    ...group,
    items: group.items.map((item) => localizeItem(item, locale)),
  }));
}

export function localizeNavLinks(links: readonly NavLink[], locale: Locale): NavLink[] {
  return links.map((link) => localizeLink(link, locale));
}

export function localizeBreadcrumbs(
  items: readonly BreadcrumbEntry[],
  locale: Locale,
): BreadcrumbEntry[] {
  return items.map((item) =>
    item.href === undefined ? item : { ...item, href: localizeHref(item.href, locale) },
  );
}
