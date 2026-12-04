import "server-only";

import { AuthenticationError } from "../errors";
import type { AccessMatchMode } from "../permissions";
import {
  hasAllPermissions as subjectHasAllPermissions,
  hasAllRoles as subjectHasAllRoles,
  hasAnyPermission as subjectHasAnyPermission,
  hasAnyRole as subjectHasAnyRole,
  hasPermission as subjectHasPermission,
  hasRole as subjectHasRole,
} from "../permissions";
import type { Permission, PublicSession, Role } from "../types";
import type { RequireSessionOptions } from "./session";
import { getSession, requireSession } from "./session";

export interface RequireAuthorizationOptions extends RequireSessionOptions {
  /** Matching mode when an array of roles is passed to `requireRole`. Default `"any"`. */
  readonly match?: AccessMatchMode;
}

export interface AuthorizationSessionSource {
  getSession(): Promise<PublicSession | null>;
  requireSession(options?: RequireSessionOptions): Promise<PublicSession>;
}

/**
 * Creates server-side RBAC and permission enforcement helpers bound to an authoritative server
 * session source (`getSession` / `requireSession`).
 *
 * Security invariants:
 *   - Roles and permissions are ALWAYS read from the verified server session—never from client
 *     arguments, search parameters, or unverified cookies.
 *   - Unauthenticated callers trigger `requireSession` (`401` or login redirect).
 *   - Authenticated callers missing the required capability throw `AuthenticationError("unauthorized")`
 *     (`403` semantics), never redirecting to `/login` (which would cause redirect loops).
 */
export function createServerAuthorization(source: AuthorizationSessionSource) {
  async function hasRole(role: Role): Promise<boolean> {
    const session = await source.getSession();
    return subjectHasRole(session?.user, role);
  }

  async function hasPermission(permission: Permission): Promise<boolean> {
    const session = await source.getSession();
    return subjectHasPermission(session?.user, permission);
  }

  async function requireRole(
    roleOrRoles: Role | readonly Role[],
    options: RequireAuthorizationOptions = {},
  ): Promise<PublicSession> {
    const session = await source.requireSession({
      onUnauthenticated: options.onUnauthenticated ?? "throw",
      loginPath: options.loginPath,
      returnTo: options.returnTo,
    });

    const allowed =
      typeof roleOrRoles === "string"
        ? subjectHasRole(session.user, roleOrRoles)
        : (options.match ?? "any") === "all"
          ? subjectHasAllRoles(session.user, roleOrRoles)
          : subjectHasAnyRole(session.user, roleOrRoles);

    if (!allowed) {
      throw new AuthenticationError({ kind: "unauthorized" });
    }
    return session;
  }

  async function requirePermission(
    permission: Permission,
    options: RequireSessionOptions = {},
  ): Promise<PublicSession> {
    const session = await source.requireSession({
      onUnauthenticated: options.onUnauthenticated ?? "throw",
      loginPath: options.loginPath,
      returnTo: options.returnTo,
    });

    if (!subjectHasPermission(session.user, permission)) {
      throw new AuthenticationError({ kind: "unauthorized" });
    }
    return session;
  }

  async function requireAnyPermission(
    permissions: readonly Permission[],
    options: RequireSessionOptions = {},
  ): Promise<PublicSession> {
    const session = await source.requireSession({
      onUnauthenticated: options.onUnauthenticated ?? "throw",
      loginPath: options.loginPath,
      returnTo: options.returnTo,
    });

    if (!subjectHasAnyPermission(session.user, permissions)) {
      throw new AuthenticationError({ kind: "unauthorized" });
    }
    return session;
  }

  async function requireAllPermissions(
    permissions: readonly Permission[],
    options: RequireSessionOptions = {},
  ): Promise<PublicSession> {
    const session = await source.requireSession({
      onUnauthenticated: options.onUnauthenticated ?? "throw",
      loginPath: options.loginPath,
      returnTo: options.returnTo,
    });

    if (!subjectHasAllPermissions(session.user, permissions)) {
      throw new AuthenticationError({ kind: "unauthorized" });
    }
    return session;
  }

  return Object.freeze({
    hasRole,
    hasPermission,
    requireRole,
    requirePermission,
    requireAnyPermission,
    requireAllPermissions,
  });
}

const defaultAuthorization = createServerAuthorization({
  getSession,
  requireSession,
});

export const hasRole = defaultAuthorization.hasRole;
export const hasPermission = defaultAuthorization.hasPermission;
export const requireRole = defaultAuthorization.requireRole;
export const requirePermission = defaultAuthorization.requirePermission;
export const requireAnyPermission = defaultAuthorization.requireAnyPermission;
export const requireAllPermissions = defaultAuthorization.requireAllPermissions;
