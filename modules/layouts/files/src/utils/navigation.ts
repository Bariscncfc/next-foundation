import type { NavGroup, NavItem, NavLink, NavMatchMode } from "@/types/navigation";

const absoluteUrl = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/** True for absolute URLs (`https://...`, `mailto:...`) and protocol-relative URLs (`//cdn...`). */
export function isExternalHref(href: string): boolean {
  return absoluteUrl.test(href);
}

/** Strips the query string, hash, and trailing slashes, keeping `/` for the root. */
export function normalizePathname(pathname: string): string {
  const path = pathname.split(/[?#]/, 1)[0] ?? "";
  const trimmed = path.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/**
 * Whether `href` matches `pathname`. Segment matching never treats `/users-old` as part of
 * `/users`, and the root only matches itself. External hrefs never match.
 */
export function isPathActive(
  pathname: string,
  href: string,
  match: NavMatchMode = "segment",
): boolean {
  if (isExternalHref(href)) return false;
  const current = normalizePathname(pathname);
  const target = normalizePathname(href);
  if (current === target) return true;
  if (match === "exact" || target === "/") return false;
  return current.startsWith(`${target}/`);
}

function isLinkActive(pathname: string, link: NavLink): boolean {
  return !link.disabled && !link.external && isPathActive(pathname, link.href, link.match);
}

/** Every enabled internal link in the groups, including nested links. */
function collectLinks(groups: readonly NavGroup[]): NavLink[] {
  return groups.flatMap((group) =>
    group.items.flatMap((item) => [
      ...(item.href === undefined ? [] : [item]),
      ...(item.items ?? []),
    ]),
  );
}

/**
 * The href of the most specific link that matches `pathname`, or `undefined`. When several links
 * match (`/settings` and `/settings/billing` on `/settings/billing`), the longest one wins, so only
 * one item is marked as current.
 */
export function getActiveHref(groups: readonly NavGroup[], pathname: string): string | undefined {
  let active: string | undefined;
  for (const link of collectLinks(groups)) {
    if (!isLinkActive(pathname, link)) continue;
    const href = normalizePathname(link.href);
    if (active === undefined || href.length > active.length) active = href;
  }
  return active;
}

/** Whether `link` is the active link returned by {@link getActiveHref}. */
export function isActiveLink(link: NavLink, activeHref: string | undefined): boolean {
  return activeHref !== undefined && !link.external && normalizePathname(link.href) === activeHref;
}

/** Whether `item` or one of its nested links is the active link. */
export function containsActiveLink(item: NavItem, activeHref: string | undefined): boolean {
  return (
    (item.href !== undefined && isActiveLink(item, activeHref)) ||
    (item.items ?? []).some((child) => isActiveLink(child, activeHref))
  );
}

/**
 * Returns the groups with only the items (and nested links) for which `keep` returns true. Items
 * that only group nested links are dropped when no nested link remains, and so are empty groups.
 *
 * Use it to hide entries a user cannot use (for example after an authorization check on the
 * server). Hiding a link is a usability measure only: every route must enforce its own access rules.
 */
export function filterNavGroups(
  groups: readonly NavGroup[],
  keep: (item: NavItem | NavLink) => boolean,
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.flatMap((item): NavItem[] => {
        if (!keep(item)) return [];
        const children = item.items?.filter((child) => keep(child));
        if (item.href === undefined) {
          return children && children.length > 0 ? [{ ...item, items: children }] : [];
        }
        return [children === undefined ? item : { ...item, items: children }];
      }),
    }))
    .filter((group) => group.items.length > 0);
}
