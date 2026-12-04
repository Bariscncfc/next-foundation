"use client";

import { useAuth } from "@/hooks/use-auth";
import {
  type AccessMatchMode,
  hasAllPermissions,
  hasAllRoles,
  hasAnyPermission,
  hasAnyRole,
  hasPermission,
  hasRole,
} from "@/lib/auth/permissions";
import type { Permission, Role } from "@/lib/auth/types";

/**
 * Client UX helper returning `true` when the authenticated user holds the requested permission(s).
 * Returns `false` while unresolved (`"loading"`), unauthenticated, or on error.
 *
 * UX convenience only: never rely on client permission checks as a security boundary.
 */
export function usePermission(
  permissionOrPermissions: Permission | readonly Permission[],
  options: { readonly match?: AccessMatchMode } = {},
): boolean {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || user === null) return false;

  if (typeof permissionOrPermissions === "string") {
    return hasPermission(user, permissionOrPermissions);
  }

  return (options.match ?? "all") === "any"
    ? hasAnyPermission(user, permissionOrPermissions)
    : hasAllPermissions(user, permissionOrPermissions);
}

/**
 * Client UX helper returning `true` when the authenticated user holds the requested role(s).
 * Returns `false` while unresolved (`"loading"`), unauthenticated, or on error.
 *
 * UX convenience only: never rely on client role checks as a security boundary.
 */
export function useRole(
  roleOrRoles: Role | readonly Role[],
  options: { readonly match?: AccessMatchMode } = {},
): boolean {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || user === null) return false;

  if (typeof roleOrRoles === "string") {
    return hasRole(user, roleOrRoles);
  }

  return (options.match ?? "any") === "all"
    ? hasAllRoles(user, roleOrRoles)
    : hasAnyRole(user, roleOrRoles);
}
