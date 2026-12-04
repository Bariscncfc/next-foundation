import type { ReactNode } from "react";

/**
 * How a navigation item decides that it is active for the current pathname.
 *
 * - `"segment"` (default): the pathname equals `href` or continues it with a new path segment, so
 *   `/users` is active on `/users/42` but not on `/users-old`. The root `/` only matches exactly.
 * - `"exact"`: the pathname equals `href` (ignoring a trailing slash, query, and hash).
 */
export type NavMatchMode = "exact" | "segment";

/** How multiple roles or permissions on a navigation item are evaluated. */
export type NavAccessMatch = "any" | "all";

/**
 * Optional access metadata for permission-aware navigation (`filterNavigationByAccess`).
 *
 * Menu visibility is a UX convenience only: every route, Server Action, and Route Handler must
 * independently verify sessions and permissions on the server.
 */
export type NavAccessRequirement = {
  /** Require an authenticated user even when no specific role or permission is listed. */
  requireAuth?: boolean;
  /** Optional role(s) required to display this entry. */
  roles?: readonly string[];
  /** Matching mode when multiple `roles` are provided. Default `"any"`. */
  roleMatch?: NavAccessMatch;
  /** Optional permission(s) required to display this entry. */
  permissions?: readonly string[];
  /** Matching mode when multiple `permissions` are provided. Default `"all"`. */
  permissionMatch?: NavAccessMatch;
};

type NavItemBase = NavAccessRequirement & {
  /** Visible label. Also the accessible name and the tooltip when the sidebar is collapsed. */
  title: string;
  /**
   * Decorative icon, rendered as an element (`<UsersIcon />`), not a component reference, so the
   * configuration can be passed from Server Components to the client navigation.
   */
  icon?: ReactNode;
  /** Short supplementary text, such as a count. It is also announced after the label. */
  badge?: string | number;
  /** Rendered as unavailable text instead of a link. */
  disabled?: boolean;
};

/** A link. Internal hrefs are app paths (`/settings`); external hrefs are absolute URLs. */
export type NavLink = NavItemBase & {
  href: string;
  /** Opens in a new tab with `rel="noopener noreferrer"`. Absolute URLs are external by default. */
  external?: boolean;
  match?: NavMatchMode;
};

/**
 * A top-level navigation item: a link, a link with nested links, or a heading that only groups
 * nested links. Nesting is one level deep.
 */
export type NavItem =
  | (NavLink & { items?: readonly NavLink[] })
  | (NavItemBase & { href?: undefined; items: readonly NavLink[] });

/** A labelled group of items, such as "Workspace" or "Settings". */
export type NavGroup = NavAccessRequirement & {
  /** Visible group label. Omit for an unlabelled group. */
  title?: string;
  items: readonly NavItem[];
};

/** One breadcrumb. Items without `href` render as text; the last item is the current page. */
export type BreadcrumbEntry = {
  label: string;
  href?: string;
};
