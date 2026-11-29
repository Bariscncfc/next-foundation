"use client";

import { useContext } from "react";

import { AuthContext, type AuthContextValue } from "@/lib/auth/client/auth-context";
import {
  type AccessMatchMode,
  hasAllPermissions,
  hasAllRoles,
  hasAnyPermission,
  hasAnyRole,
  hasPermission,
  hasRole,
} from "@/lib/auth/permissions";
import type { AuthStatus, AuthUser, Permission, PublicSession, Role } from "@/lib/auth/types";

export interface UseSessionResult {
  readonly status: AuthStatus;
  readonly session: PublicSession | null;
  readonly user: AuthUser | null;
  readonly isAuthenticated: boolean;
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly revalidateSession: () => Promise<PublicSession | null>;
}

/**
 * Returns the client-safe authentication context provided by `<AuthProvider>`.
 * Contains public user information, status, roles, permissions, and auth lifecycle operations—never tokens.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used within an <AuthProvider>.");
  }
  return context;
}

/** Focused session hook returning the public session state and revalidation trigger. */
export function useSession(): UseSessionResult {
  const { status, session, user, isAuthenticated, isLoading, error, revalidateSession } = useAuth();
  return {
    status,
    session,
    user,
    isAuthenticated,
    isLoading,
    error,
    revalidateSession,
  };
}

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
