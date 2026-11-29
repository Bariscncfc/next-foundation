// Pure, deny-by-default role and permission policy helpers.
//
// Shared by server-side authorization guards (`src/lib/auth/server/authorization.ts`),
// navigation filtering (`src/lib/auth/navigation.ts`), client hooks (`src/hooks/use-auth.ts`),
// and presentational UI guards (`src/components/shared/auth/*`).
//
// Rules:
//   1. Deny by default: missing subjects, empty identifiers, unknown roles/permissions, and
//      empty required lists (`hasAnyPermission(user, [])`, `hasAllPermissions(user, [])`) return `false`.
//   2. Exact string matching only: there are NO implicit wildcard permissions (`*` or `users:*`).
//   3. Client callers use these helpers for UX only; authoritative checks run on the server.
import type { AuthSubject, Permission, Role } from "./types";

export type AccessMatchMode = "any" | "all";

export interface AccessPolicy {
  /** Require an authenticated subject even when `roles` and `permissions` are omitted. */
  readonly requireAuth?: boolean;
  readonly roles?: readonly Role[];
  /** Default `"any"`. */
  readonly roleMatch?: AccessMatchMode;
  readonly permissions?: readonly Permission[];
  /** Default `"all"`. */
  readonly permissionMatch?: AccessMatchMode;
}

function normalizeIdentifier(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 128 ? trimmed : undefined;
}

function toSet(values: readonly string[] | undefined): ReadonlySet<string> {
  if (!Array.isArray(values) || values.length === 0) return new Set();
  const result = new Set<string>();
  for (const entry of values) {
    const normalized = normalizeIdentifier(entry);
    if (normalized !== undefined) result.add(normalized);
  }
  return result;
}

/** True when `subject` holds the exact `role`. */
export function hasRole(subject: AuthSubject | null | undefined, role: Role): boolean {
  if (subject == null) return false;
  const target = normalizeIdentifier(role);
  if (target === undefined) return false;
  return toSet(subject.roles).has(target);
}

/** True when `roles` is non-empty and `subject` holds at least one of the listed roles. */
export function hasAnyRole(
  subject: AuthSubject | null | undefined,
  roles: readonly Role[],
): boolean {
  if (subject == null || !Array.isArray(roles) || roles.length === 0) return false;
  const assigned = toSet(subject.roles);
  if (assigned.size === 0) return false;
  for (const role of roles) {
    const target = normalizeIdentifier(role);
    if (target !== undefined && assigned.has(target)) return true;
  }
  return false;
}

/** True when `roles` is non-empty and `subject` holds every listed role. */
export function hasAllRoles(
  subject: AuthSubject | null | undefined,
  roles: readonly Role[],
): boolean {
  if (subject == null || !Array.isArray(roles) || roles.length === 0) return false;
  const assigned = toSet(subject.roles);
  for (const role of roles) {
    const target = normalizeIdentifier(role);
    if (target === undefined || !assigned.has(target)) return false;
  }
  return true;
}

/** True when `subject` holds the exact `permission`. */
export function hasPermission(
  subject: AuthSubject | null | undefined,
  permission: Permission,
): boolean {
  if (subject == null) return false;
  const target = normalizeIdentifier(permission);
  if (target === undefined) return false;
  return toSet(subject.permissions).has(target);
}

/** True when `permissions` is non-empty and `subject` holds at least one listed permission. */
export function hasAnyPermission(
  subject: AuthSubject | null | undefined,
  permissions: readonly Permission[],
): boolean {
  if (subject == null || !Array.isArray(permissions) || permissions.length === 0) return false;
  const assigned = toSet(subject.permissions);
  if (assigned.size === 0) return false;
  for (const permission of permissions) {
    const target = normalizeIdentifier(permission);
    if (target !== undefined && assigned.has(target)) return true;
  }
  return false;
}

/** True when `permissions` is non-empty and `subject` holds every listed permission. */
export function hasAllPermissions(
  subject: AuthSubject | null | undefined,
  permissions: readonly Permission[],
): boolean {
  if (subject == null || !Array.isArray(permissions) || permissions.length === 0) return false;
  const assigned = toSet(subject.permissions);
  for (const permission of permissions) {
    const target = normalizeIdentifier(permission);
    if (target === undefined || !assigned.has(target)) return false;
  }
  return true;
}

/**
 * Evaluates a combined role + permission `AccessPolicy`.
 *
 * - If no restrictions are configured (`requireAuth !== true`, `roles === undefined`,
 *   `permissions === undefined`), access is allowed (for example public navigation items).
 * - If `roles` or `permissions` is provided (even as an empty array `[]`), `subject` must be
 *   authenticated and satisfy every configured clause (deny by default).
 */
export function evaluateAccessPolicy(
  subject: AuthSubject | null | undefined,
  policy: AccessPolicy,
): boolean {
  const hasRoleConstraint = policy.roles !== undefined;
  const hasPermissionConstraint = policy.permissions !== undefined;
  const requiresSubject =
    policy.requireAuth === true || hasRoleConstraint || hasPermissionConstraint;

  if (!requiresSubject) return true;
  if (subject == null) return false;

  if (hasRoleConstraint) {
    const mode = policy.roleMatch ?? "any";
    const roleAllowed =
      mode === "all" ? hasAllRoles(subject, policy.roles) : hasAnyRole(subject, policy.roles);
    if (!roleAllowed) return false;
  }

  if (hasPermissionConstraint) {
    const mode = policy.permissionMatch ?? "all";
    const permissionAllowed =
      mode === "any"
        ? hasAnyPermission(subject, policy.permissions)
        : hasAllPermissions(subject, policy.permissions);
    if (!permissionAllowed) return false;
  }

  return true;
}
