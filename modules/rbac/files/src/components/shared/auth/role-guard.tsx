"use client";

import type { ReactNode } from "react";

import { useAuth } from "@/hooks/use-auth";
import { type AccessMatchMode, hasAllRoles, hasAnyRole, hasRole } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/types";

export interface RoleGuardProps {
  readonly children: ReactNode;
  /** Single required role (`role` or `roles` must be supplied). */
  readonly role?: Role;
  /** Multiple roles evaluated according to `match` (default `"any"`). */
  readonly roles?: readonly Role[];
  /** Matching mode when `roles` is provided. Default `"any"`. */
  readonly match?: AccessMatchMode;
  /** Rendered when the user is authenticated but lacks the required role(s). Default `null`. */
  readonly fallback?: ReactNode;
  /** Rendered when the visitor is unauthenticated (defaults to `fallback`). */
  readonly unauthenticatedFallback?: ReactNode;
  /** Rendered while session status is unresolved (`"loading"`). Default `null` (never flashes restricted UI). */
  readonly loadingFallback?: ReactNode;
}

/**
 * Presentational client guard for role-gated UI sections.
 *
 * Deny by default: `children` are never rendered while unresolved, unauthenticated, or missing
 * the required role(s).
 *
 * UX behavior only: authoritative checks MUST run on the server (`requireRole` / `requirePermission`).
 */
export function RoleGuard({
  children,
  role,
  roles,
  match = "any",
  fallback = null,
  unauthenticatedFallback,
  loadingFallback = null,
}: RoleGuardProps) {
  const { status, user } = useAuth();

  if (status === "loading") {
    return <>{loadingFallback}</>;
  }

  if (status !== "authenticated" || user === null) {
    return <>{unauthenticatedFallback === undefined ? fallback : unauthenticatedFallback}</>;
  }

  let allowed = false;
  if (role !== undefined && roles !== undefined) {
    const singleOk = hasRole(user, role);
    const listOk = match === "all" ? hasAllRoles(user, roles) : hasAnyRole(user, roles);
    allowed = match === "all" ? singleOk && listOk : singleOk || listOk;
  } else if (role !== undefined) {
    allowed = hasRole(user, role);
  } else if (roles !== undefined) {
    allowed = match === "all" ? hasAllRoles(user, roles) : hasAnyRole(user, roles);
  }

  if (!allowed) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
