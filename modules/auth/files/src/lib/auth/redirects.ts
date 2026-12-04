// Internal post-login and post-logout redirect validation.
//
// Untrusted `returnTo` / `callbackUrl` search parameters are a classic open-redirect vector.
// `sanitizeRedirectPath` accepts only well-formed internal root-relative paths and rejects
// external URLs, protocol-relative URLs, backslashes, encoded slash/backslash bypasses, control
// characters, dot-segment climbs, and auth-route redirect loops.

const SENTINEL_ORIGIN = "https://redirect-guard.invalid";
const MAX_REDIRECT_LENGTH = 2048;
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;
const ENCODED_BYPASS = /%(?:2f|5c|00|09|0a|0d|1f|7f)/i;
const LOGIN_PATHS: readonly string[] = ["/login", "/signin", "/sign-in"];
const LOGOUT_PATHS: readonly string[] = ["/logout", "/signout", "/sign-out"];
const DEFAULT_DISALLOWED_PATHS: readonly string[] = [...LOGIN_PATHS, ...LOGOUT_PATHS];

export interface RedirectValidationOptions {
  /** Safe internal fallback path used when `candidate` is missing or rejected. Default `"/"`. */
  readonly fallback?: string;
  /** Additional paths (exact or segment prefix) that must never be redirect targets (prevents loops). */
  readonly disallowedPaths?: readonly string[];
  /** Current pathname to exclude as a redirect loop target when applicable. */
  readonly currentPath?: string;
  /** Allow redirecting to `/login` (used for post-logout destinations while still blocking `/logout`). */
  readonly allowLoginPaths?: boolean;
}

function normalizePathOnly(pathname: string): string {
  const clean = pathname.replace(/\/+$/, "");
  return clean === "" ? "/" : clean;
}

// A leading segment shaped like a locale (`en`, `tr`, `pt-BR`). Locale-prefixed routing puts auth
// routes at `/tr/logout`, so disallowed paths are also matched without such a segment. Blocking a
// non-locale path of the same shape only falls back to the safe default.
const LOCALE_SEGMENT = /^\/[a-z]{2,3}(?:-[a-z0-9]{2,8})*(?=\/|$)/i;

function withoutLocaleSegment(pathname: string): string {
  return normalizePathOnly(pathname.replace(LOCALE_SEGMENT, ""));
}

function matchesDisallowedPath(pathname: string, disallowed: string): boolean {
  const blocked = normalizePathOnly(disallowed);
  if (blocked === "/") return false;
  const blockedForms = [blocked, withoutLocaleSegment(blocked)].filter((form) => form !== "/");
  const target = normalizePathOnly(pathname);
  return [target, withoutLocaleSegment(target)].some((candidate) =>
    blockedForms.some((form) => candidate === form || candidate.startsWith(`${form}/`)),
  );
}

function fullyDecodeSafely(value: string): string | undefined {
  let current = value;
  for (let round = 0; round < 3; round += 1) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) return current;
      if (CONTROL_OR_BACKSLASH.test(next)) return undefined;
      current = next;
    } catch {
      return undefined;
    }
  }
  return current;
}

function assertSafeFallback(fallback: string): string {
  if (
    fallback.length === 0 ||
    fallback.length > MAX_REDIRECT_LENGTH ||
    !fallback.startsWith("/") ||
    fallback.startsWith("//") ||
    CONTROL_OR_BACKSLASH.test(fallback)
  ) {
    return "/";
  }
  return fallback;
}

/**
 * Validates an untrusted redirect target (`returnTo`, `callbackUrl`, `next`) and returns a
 * guaranteed-internal root-relative path (`pathname + search + hash`) or `fallback`.
 */
export function sanitizeRedirectPath(
  candidate: unknown,
  options: RedirectValidationOptions = {},
): string {
  const fallback = assertSafeFallback(options.fallback ?? "/");

  if (typeof candidate !== "string") return fallback;
  const raw = candidate.trim();
  if (raw.length === 0 || raw.length > MAX_REDIRECT_LENGTH) return fallback;

  // Must begin with a single "/" and never "//" (protocol-relative) or contain "\" or control bytes.
  if (!raw.startsWith("/") || raw.startsWith("//") || CONTROL_OR_BACKSLASH.test(raw)) {
    return fallback;
  }

  // Inspect the path portion (before `?` or `#`) for encoded slash/backslash/control bypasses and `..`.
  const rawPathPart = raw.split(/[?#]/, 1)[0] ?? "";
  if (ENCODED_BYPASS.test(rawPathPart)) return fallback;

  const decodedPath = fullyDecodeSafely(rawPathPart);
  if (
    decodedPath === undefined ||
    !decodedPath.startsWith("/") ||
    decodedPath.startsWith("//") ||
    CONTROL_OR_BACKSLASH.test(decodedPath)
  ) {
    return fallback;
  }

  const segments = decodedPath.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw, SENTINEL_ORIGIN);
  } catch {
    return fallback;
  }

  if (
    parsed.origin !== SENTINEL_ORIGIN ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    !parsed.pathname.startsWith("/") ||
    parsed.pathname.startsWith("//")
  ) {
    return fallback;
  }

  const defaultBlocked = options.allowLoginPaths ? LOGOUT_PATHS : DEFAULT_DISALLOWED_PATHS;
  const disallowed = [
    ...defaultBlocked,
    ...(options.disallowedPaths ?? []),
    ...(options.currentPath === undefined ? [] : [options.currentPath]),
  ];

  if (disallowed.some((blocked) => matchesDisallowedPath(parsed.pathname, blocked))) {
    return fallback;
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

/**
 * Builds a login URL with a validated `returnTo` query parameter when the destination differs
 * from the default post-login landing path.
 */
export function buildLoginRedirectUrl(
  loginPath: string,
  returnTo?: string | null,
  options: { readonly defaultReturnTo?: string; readonly paramName?: string } = {},
): string {
  const safeLoginPath = assertSafeFallback(loginPath);
  const defaultTarget = assertSafeFallback(options.defaultReturnTo ?? "/");
  const paramName = options.paramName ?? "returnTo";

  if (returnTo === undefined || returnTo === null || returnTo === "") {
    return safeLoginPath;
  }

  const safeTarget = sanitizeRedirectPath(returnTo, {
    fallback: defaultTarget,
    disallowedPaths: [safeLoginPath],
  });

  if (safeTarget === defaultTarget) {
    return safeLoginPath;
  }

  const url = new URL(safeLoginPath, SENTINEL_ORIGIN);
  url.searchParams.set(paramName, safeTarget);
  return `${url.pathname}${url.search}`;
}
