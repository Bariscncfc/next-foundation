import "server-only";

import { AuthenticationError } from "../errors";

/** Read-only cookie store view (compatible with Next.js `await cookies()`). */
export interface CookieReader {
  get(name: string): { readonly name: string; readonly value: string } | undefined;
}

/** Mutable cookie store view available ONLY in Server Actions and Route Handlers. */
export interface CookieMutator extends CookieReader {
  set(name: string, value: string, options: CookieSerializeAttributes): void;
}

export interface CookieSerializeAttributes {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: "lax" | "strict";
  readonly path: string;
  readonly maxAge?: number;
  readonly expires?: Date;
}

export interface AuthCookieConfigInput {
  readonly isProduction: boolean;
  readonly sessionCookieName?: string;
  readonly csrfCookieName?: string;
  readonly sameSite?: "lax" | "strict";
  /** Maximum session cookie lifetime in seconds. Default 7 days (`604800`). */
  readonly maxAgeSeconds?: number;
  /** Default CSRF cookie lifetime in seconds. Default 12 hours (`43200`). */
  readonly csrfMaxAgeSeconds?: number;
  /**
   * Optional override for HTTPS local development (`true`). Passing `false` when
   * `isProduction === true` is rejected so production cookies can never lose `Secure`.
   */
  readonly secure?: boolean;
}

export interface ResolvedAuthCookieConfig {
  readonly isProduction: boolean;
  readonly sessionCookieName: string;
  readonly csrfCookieName: string;
  readonly secure: boolean;
  readonly sameSite: "lax" | "strict";
  readonly path: "/";
  readonly maxAgeSeconds: number;
  readonly csrfMaxAgeSeconds: number;
}

const DEFAULT_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_CSRF_MAX_AGE_SECONDS = 12 * 60 * 60;
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function validateCookieName(name: string, secure: boolean): string {
  if (!COOKIE_NAME_PATTERN.test(name)) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
      message: "Invalid authentication cookie name.",
    });
  }
  // RFC 6265bis: `__Host-` and `__Secure-` cookies are rejected by browsers unless `Secure` is set.
  if ((name.startsWith("__Host-") || name.startsWith("__Secure-")) && !secure) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
      message: "Prefixed __Host- and __Secure- cookies require Secure=true.",
    });
  }
  return name;
}

/**
 * Resolves cookie names and security attributes.
 *
 * - Production (`isProduction: true`): uses `__Host-nf_session` and `__Host-nf_csrf` with
 *   `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and no `Domain` attribute (host-only).
 * - Local HTTP development (`isProduction: false`): uses `nf_session` and `nf_csrf` because
 *   browsers reject `__Host-` cookies on `http://localhost` without TLS.
 */
export function resolveAuthCookieConfig(input: AuthCookieConfigInput): ResolvedAuthCookieConfig {
  if (input.isProduction && input.secure === false) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
      message: "Production authentication cookies must never set Secure=false.",
    });
  }

  const secure = input.isProduction ? true : (input.secure ?? false);
  const sessionCookieName = validateCookieName(
    input.sessionCookieName ?? (secure ? "__Host-nf_session" : "nf_session"),
    secure,
  );
  const csrfCookieName = validateCookieName(
    input.csrfCookieName ?? (secure ? "__Host-nf_csrf" : "nf_csrf"),
    secure,
  );
  const maxAgeSeconds = input.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  const csrfMaxAgeSeconds = input.csrfMaxAgeSeconds ?? DEFAULT_CSRF_MAX_AGE_SECONDS;

  if (!Number.isInteger(maxAgeSeconds) || maxAgeSeconds <= 0) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
      message: "maxAgeSeconds must be a positive integer.",
    });
  }

  return Object.freeze({
    isProduction: input.isProduction,
    sessionCookieName,
    csrfCookieName,
    secure,
    sameSite: input.sameSite ?? "lax",
    path: "/",
    maxAgeSeconds,
    csrfMaxAgeSeconds,
  });
}

export function buildSessionCookieAttributes(
  config: ResolvedAuthCookieConfig,
  expiresAtIso: string,
  nowMs: number = Date.now(),
): CookieSerializeAttributes {
  const expiresMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    throw new AuthenticationError({
      kind: "session-expired",
    });
  }
  const remainingSeconds = Math.max(1, Math.floor((expiresMs - nowMs) / 1000));
  const boundedSeconds = Math.min(remainingSeconds, config.maxAgeSeconds);
  return {
    httpOnly: true,
    secure: config.secure,
    sameSite: config.sameSite,
    path: config.path,
    maxAge: boundedSeconds,
    expires: new Date(nowMs + boundedSeconds * 1000),
  };
}

export function buildExpiredCookieAttributes(
  config: ResolvedAuthCookieConfig,
): CookieSerializeAttributes {
  return {
    httpOnly: true,
    secure: config.secure,
    sameSite: config.sameSite,
    path: config.path,
    maxAge: 0,
    expires: new Date(0),
  };
}

export function readSessionCookieValue(
  cookies: CookieReader,
  config: ResolvedAuthCookieConfig,
): string | undefined {
  const raw = cookies.get(config.sessionCookieName)?.value;
  return raw === undefined || raw === "" ? undefined : raw;
}

/** Writes the session cookie. Call ONLY inside a Server Action or Route Handler. */
export function writeSessionCookieValue(
  cookies: CookieMutator,
  config: ResolvedAuthCookieConfig,
  value: string,
  expiresAtIso: string,
  nowMs: number = Date.now(),
): CookieSerializeAttributes {
  const attributes = buildSessionCookieAttributes(config, expiresAtIso, nowMs);
  cookies.set(config.sessionCookieName, value, attributes);
  return attributes;
}

/** Deletes the session cookie with matching `Path=/`, `SameSite`, `Secure`, and `HttpOnly` flags. */
export function clearSessionCookieValue(
  cookies: CookieMutator,
  config: ResolvedAuthCookieConfig,
): CookieSerializeAttributes {
  const attributes = buildExpiredCookieAttributes(config);
  cookies.set(config.sessionCookieName, "", attributes);
  return attributes;
}

export function readCsrfCookieValue(
  cookies: CookieReader,
  config: ResolvedAuthCookieConfig,
): string | undefined {
  const raw = cookies.get(config.csrfCookieName)?.value;
  return raw === undefined || raw === "" ? undefined : raw;
}

/** Writes the `HttpOnly` CSRF token cookie. Call ONLY inside a Server Action or Route Handler. */
export function writeCsrfCookieValue(
  cookies: CookieMutator,
  config: ResolvedAuthCookieConfig,
  token: string,
  nowMs: number = Date.now(),
): CookieSerializeAttributes {
  const attributes: CookieSerializeAttributes = {
    httpOnly: true,
    secure: config.secure,
    sameSite: config.sameSite,
    path: config.path,
    maxAge: config.csrfMaxAgeSeconds,
    expires: new Date(nowMs + config.csrfMaxAgeSeconds * 1000),
  };
  cookies.set(config.csrfCookieName, token, attributes);
  return attributes;
}

export function clearCsrfCookieValue(
  cookies: CookieMutator,
  config: ResolvedAuthCookieConfig,
): CookieSerializeAttributes {
  const attributes = buildExpiredCookieAttributes(config);
  cookies.set(config.csrfCookieName, "", attributes);
  return attributes;
}
