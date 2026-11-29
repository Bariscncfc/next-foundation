// Permission- and role-aware navigation filtering decoupled from layout shells.
//
// `DashboardLayout`, `PublicLayout`, and `SidebarNav` stay pure layout primitives that render
// whatever `NavGroup[]` they receive. Call `filterNavigationByAccess(groups, user)` on the server
// (or in a client shell using `useAuth()`) before passing `navigation` to a layout.
//
// Menu visibility is UX only: hiding an item never protects the underlying route or API.
import type { NavAccessRequirement, NavGroup, NavItem, NavLink } from "@/types/navigation";
import { filterNavGroups } from "@/utils/navigation";

import { evaluateAccessPolicy } from "./permissions";
import type { AuthSubject } from "./types";

/** Checks whether `subject` satisfies the optional role/permission rules of a navigation entry. */
export function canViewNavEntry(
  entry: NavAccessRequirement,
  subject: AuthSubject | null | undefined,
): boolean {
  return evaluateAccessPolicy(subject, {
    requireAuth: entry.requireAuth,
    roles: entry.roles,
    roleMatch: entry.roleMatch,
    permissions: entry.permissions,
    permissionMatch: entry.permissionMatch,
  });
}

function stripEmptyChildren(item: NavItem): NavItem {
  if (item.href !== undefined && item.items !== undefined && item.items.length === 0) {
    const { items: _removed, ...rest } = item;
    return rest;
  }
  return item;
}

/**
 * Returns a new `NavGroup[]` containing only the groups, items, and nested links permitted for
 * `subject`, preserving original ordering without mutating `groups`.
 *
 * - Groups failing their own access requirement or left with zero visible items are omitted.
 * - Heading-only parent items left with zero visible nested links are omitted.
 * - Linked parent items (`href` + `items`) whose nested links are all filtered out remain visible
 *   as standalone links if the parent itself is permitted.
 */
export function filterNavigationByAccess(
  groups: readonly NavGroup[],
  subject: AuthSubject | null | undefined,
): NavGroup[] {
  const permittedGroups = groups.filter((group) => canViewNavEntry(group, subject));
  const filtered = filterNavGroups(permittedGroups, (entry: NavItem | NavLink) =>
    canViewNavEntry(entry, subject),
  );
  return filtered.map((group) => ({
    ...group,
    items: group.items.map(stripEmptyChildren),
  }));
}
