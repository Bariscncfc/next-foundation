// Nav/breadcrumb localization helpers. Staged only when `layouts` is selected (`has:layouts`).
import type { BreadcrumbEntry, NavGroup, NavItem, NavLink } from "@/types/navigation";

import type { Locale } from "./config";
import { localizeHref } from "./navigation";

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
