"use client";

import type { ReactNode } from "react";

import { useAuth } from "@/hooks/use-auth";
import {
  type AccessMatchMode,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
} from "@/lib/auth/permissions";
import type { Permission } from "@/lib/auth/types";

export interface PermissionGuardProps {
  readonly children: ReactNode;
  /** Single required permission (`permission` or `permissions` must be supplied). */
  readonly permission?: Permission;
  /** Multiple permissions evaluated according to `match` (default `"all"`). */
  readonly permissions?: readonly Permission[];
  /** Matching mode when `permissions` is provided. Default `"all"`. */
  readonly match?: AccessMatchMode;
  /** Rendered when the user is authenticated but lacks the required permission(s). Default `null`. */
  readonly fallback?: ReactNode;
  /** Rendered when the visitor is unauthenticated (defaults to `fallback`). */
  readonly unauthenticatedFallback?: ReactNode;
  /** Rendered while session status is unresolved (`"loading"`). Default `null` (never flashes restricted UI). */
  readonly loadingFallback?: ReactNode;
}

/**
 * Presentational client guard for permission-gated UI controls and sections.
 *
 * Deny by default: if neither `permission` nor `permissions` is satisfied—or while authentication
 * is still `"loading"`—`children` are never rendered.
 *
 * UX behavior only: every Server Component, Server Action, and Route Handler MUST independently
 * enforce permissions on the server (`requirePermission`).
 */
export function PermissionGuard({
  children,
  permission,
  permissions,
  match = "all",
  fallback = null,
  unauthenticatedFallback,
  loadingFallback = null,
}: PermissionGuardProps) {
  const { status, user } = useAuth();

  if (status === "loading") {
    return <>{loadingFallback}</>;
  }

  if (status !== "authenticated" || user === null) {
    return <>{unauthenticatedFallback === undefined ? fallback : unauthenticatedFallback}</>;
  }

  let allowed = false;
  if (permission !== undefined && permissions !== undefined) {
    const singleOk = hasPermission(user, permission);
    const listOk =
      match === "any" ? hasAnyPermission(user, permissions) : hasAllPermissions(user, permissions);
    allowed = match === "any" ? singleOk || listOk : singleOk && listOk;
  } else if (permission !== undefined) {
    allowed = hasPermission(user, permission);
  } else if (permissions !== undefined) {
    allowed =
      match === "any" ? hasAnyPermission(user, permissions) : hasAllPermissions(user, permissions);
  }

  if (!allowed) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
