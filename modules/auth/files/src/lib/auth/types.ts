// Backend-independent authentication domain types and runtime schemas.
//
// Private credentials (`SessionCredentials`, `Session`) and client-safe public data
// (`PublicSession`, `AuthUser`) are separated by design. `toPublicSession()` copies an explicit
// allowlist of public fields so access tokens, refresh tokens, and opaque session secrets can
// never leak into React props, RSC hydration payloads, or browser state.
import { z } from "zod";

/** Role identifier assigned by the authoritative backend (for example `"admin"` or `"member"`). */
export type Role = string;

/** Explicit capability identifier (for example `"projects:read"` or `"users:manage"`). */
export type Permission = string;

const safeIdentifierPattern = /^[A-Za-z0-9_.:/-]{1,128}$/;

export const roleSchema = z.string().trim().regex(safeIdentifierPattern, {
  error: "Invalid role identifier",
});

export const permissionSchema = z.string().trim().regex(safeIdentifierPattern, {
  error: "Invalid permission identifier",
});

export const userAttributeValueSchema = z.union([
  z.string().max(512),
  z.number(),
  z.boolean(),
  z.null(),
]);

export const authUserSchema = z.object({
  id: z.string().trim().min(1).max(256),
  email: z.string().trim().min(1).max(320).optional(),
  name: z.string().trim().min(1).max(256).optional(),
  imageUrl: z
    .url({ protocol: /^https?$/, error: "Must be an http(s) URL" })
    .max(2048)
    .optional(),
  roles: z.array(roleSchema).max(128).default([]),
  permissions: z.array(permissionSchema).max(512).default([]),
  tenantId: z.string().trim().min(1).max(128).optional(),
  attributes: z.record(z.string().min(1).max(64), userAttributeValueSchema).optional(),
});

/** Normalized authenticated user profile safe to expose to UI components. */
export interface AuthUser {
  readonly id: string;
  readonly email?: string;
  readonly name?: string;
  readonly imageUrl?: string;
  readonly roles: readonly Role[];
  readonly permissions: readonly Permission[];
  readonly tenantId?: string;
  readonly attributes?: Readonly<Record<string, string | number | boolean | null>>;
}

/** Minimal subject shape required by pure role and permission helpers. */
export interface AuthSubject {
  readonly roles: readonly Role[];
  readonly permissions: readonly Permission[];
}

export const loginInputSchema = z.object({
  identifier: z
    .string({ error: "Enter your email or username." })
    .trim()
    .min(1, { error: "Enter your email or username." })
    .max(320, { error: "Identifier is too long." }),
  // Never trim or echo passwords: leading/trailing spaces may be part of a user's passphrase.
  secret: z
    .string({ error: "Enter your password." })
    .min(1, { error: "Enter your password." })
    .max(1024, { error: "Password is too long." }),
  rememberMe: z.boolean().optional(),
  tenantId: z.string().trim().min(1).max(128).optional(),
  metadata: z.record(z.string().min(1).max(64), z.string().max(256)).optional(),
});

/** Server-validated login payload forwarded to the configured `AuthAdapter`. */
export interface LoginInput {
  readonly identifier: string;
  readonly secret: string;
  readonly rememberMe?: boolean;
  readonly tenantId?: string;
  readonly metadata?: Readonly<Record<string, string>>;
}

export const isoTimestampSchema = z.iso.datetime({ offset: true });

/**
 * Private credentials held strictly on the server (encrypted cookie or server `SessionStore`).
 * Never include this interface in client props, React Context, Zustand, or TanStack Query.
 */
export interface SessionCredentials {
  readonly sessionId?: string;
  readonly accessToken?: string;
  readonly refreshToken?: string;
  readonly accessTokenExpiresAt?: string;
  readonly refreshTokenExpiresAt?: string;
}

/** Complete server-side session record. */
export interface Session {
  /** Internal opaque session handle (safe for process-local refresh coordination; not a bearer token). */
  readonly id: string;
  readonly user: AuthUser;
  readonly issuedAt: string;
  readonly expiresAt: string;
  readonly credentials?: SessionCredentials;
}

export const publicSessionSchema = z.object({
  user: authUserSchema,
  expiresAt: isoTimestampSchema,
});

/**
 * Client-safe representation of an authenticated session.
 *
 * Contains zero tokens, secrets, or backend session identifiers.
 */
export interface PublicSession {
  readonly user: AuthUser;
  readonly expiresAt: string;
}

/** Client authentication lifecycle states. */
export type AuthStatus = "loading" | "authenticated" | "unauthenticated" | "error";

/** Copies only safe public user attributes, stripping any unexpected runtime properties. */
export function sanitizeAuthUser(user: AuthUser): AuthUser {
  const attributes =
    user.attributes === undefined ? undefined : Object.freeze({ ...user.attributes });
  return Object.freeze({
    id: user.id,
    ...(user.email === undefined ? {} : { email: user.email }),
    ...(user.name === undefined ? {} : { name: user.name }),
    ...(user.imageUrl === undefined ? {} : { imageUrl: user.imageUrl }),
    roles: Object.freeze([...new Set(user.roles)]),
    permissions: Object.freeze([...new Set(user.permissions)]),
    ...(user.tenantId === undefined ? {} : { tenantId: user.tenantId }),
    ...(attributes === undefined ? {} : { attributes }),
  });
}

/**
 * Strips private credentials and internal session metadata, returning a frozen `PublicSession`
 * safe to pass across Server -> Client Component boundaries or return from JSON Route Handlers.
 */
export function toPublicSession(session: Pick<Session, "user" | "expiresAt">): PublicSession {
  return Object.freeze({
    user: sanitizeAuthUser(session.user),
    expiresAt: session.expiresAt,
  });
}

/** True when an ISO-8601 timestamp is invalid or at/before `nowMs + skewMs`. */
export function isTimestampExpired(
  isoTimestamp: string | undefined,
  nowMs: number = Date.now(),
  skewMs = 0,
): boolean {
  if (isoTimestamp === undefined) return false;
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) return true;
  return parsed <= nowMs + skewMs;
}
