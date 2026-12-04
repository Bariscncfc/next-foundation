import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { AuthenticationError } from "../errors";

export const CSRF_HEADER_NAME = "x-csrf-token";
export const CSRF_FORM_FIELD = "_csrf";

const STATE_CHANGING_METHODS: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const TOKEN_NONCE_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export interface HeaderLookup {
  get(name: string): string | null | undefined;
}

export interface CsrfOriginOptions {
  /** Explicit allowlist of trusted origins (`https://app.example.com`). */
  readonly trustedOrigins?: readonly string[];
  /** Trust `X-Forwarded-Host` and `X-Forwarded-Proto` from a reverse proxy you control. Default `false`. */
  readonly trustProxy?: boolean;
  /** Require HTTPS protocol on derived request origins in production. Default `false`. */
  readonly isProduction?: boolean;
}

export interface CsrfVerificationInput extends CsrfOriginOptions {
  readonly method: string;
  readonly headers: HeaderLookup;
  /** Expected token read from the `HttpOnly` CSRF cookie when double-submit protection is enabled. */
  readonly cookieToken?: string;
  /** Token supplied by the caller (`x-csrf-token` header or `_csrf` form field). */
  readonly submittedToken?: string;
  /** Require a matching CSRF token in addition to Origin/Fetch-Metadata verification. Default `false`. */
  readonly requireToken?: boolean;
  /** Optional server secret (>= 32 chars) used to verify HMAC session binding on CSRF tokens. */
  readonly secret?: string;
  /** Optional session ID bound into the CSRF token. */
  readonly sessionId?: string;
}

function parseOrigin(urlOrOrigin: string | null | undefined): string | null {
  if (typeof urlOrOrigin !== "string") return null;
  const trimmed = urlOrOrigin.trim();
  if (trimmed.length === 0 || trimmed === "null") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function firstHeaderToken(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const first = raw.split(",", 1)[0]?.trim();
  return first === undefined || first === "" ? undefined : first;
}

function resolveRequestHostOrigin(
  headers: HeaderLookup,
  options: CsrfOriginOptions,
): string | null {
  const host = options.trustProxy
    ? (firstHeaderToken(headers.get("x-forwarded-host")) ?? firstHeaderToken(headers.get("host")))
    : firstHeaderToken(headers.get("host"));

  if (host === undefined || /[\\/\s@]/.test(host)) return null;

  let proto: string;
  if (options.trustProxy) {
    const forwardedProto = firstHeaderToken(headers.get("x-forwarded-proto"))?.toLowerCase();
    if (forwardedProto === "https" || forwardedProto === "http") {
      proto = forwardedProto;
    } else {
      proto = options.isProduction ? "https" : "http";
    }
  } else {
    proto = options.isProduction ? "https" : "http";
  }

  return parseOrigin(`${proto}://${host}`);
}

function computeCsrfMac(nonce: string, secret: string, sessionId: string): string {
  return createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(`nf-csrf-v1:${sessionId}:${nonce}`, "utf8")
    .digest("base64url");
}

function safeEqualStrings(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  if (leftBuf.length === 0 || leftBuf.length !== rightBuf.length) return false;
  return timingSafeEqual(leftBuf, rightBuf);
}

/**
 * Generates a cryptographic CSRF token. When `secret` is provided, binds the random nonce to
 * `sessionId` (or `"anonymous"` before login) using HMAC-SHA256.
 */
export function issueCsrfToken(
  options: {
    readonly secret?: string;
    readonly sessionId?: string;
  } = {},
): string {
  const nonce = randomBytes(32).toString("base64url");
  if (options.secret === undefined || options.secret.length < 32) {
    return nonce;
  }
  const mac = computeCsrfMac(nonce, options.secret, options.sessionId ?? "anonymous");
  return `${nonce}.${mac}`;
}

/** Constant-time verification of a double-submit / HMAC-bound CSRF token pair. */
export function verifyCsrfToken(input: {
  readonly cookieToken: string | undefined;
  readonly submittedToken: string | undefined;
  readonly secret?: string;
  readonly sessionId?: string;
}): boolean {
  const { cookieToken, submittedToken } = input;
  if (
    typeof cookieToken !== "string" ||
    typeof submittedToken !== "string" ||
    cookieToken.length === 0 ||
    cookieToken.length > 512
  ) {
    return false;
  }

  if (!safeEqualStrings(cookieToken, submittedToken)) {
    return false;
  }

  if (input.secret !== undefined && input.secret.length >= 32) {
    const parts = cookieToken.split(".");
    if (parts.length !== 2) return false;
    const [nonce, mac] = parts;
    if (!nonce || !mac || !TOKEN_NONCE_PATTERN.test(nonce)) return false;
    const expectedMac = computeCsrfMac(nonce, input.secret, input.sessionId ?? "anonymous");
    return safeEqualStrings(mac, expectedMac);
  }

  return TOKEN_NONCE_PATTERN.test(cookieToken);
}

/** Rejects `GET`, `HEAD`, `OPTIONS`, and unknown HTTP verbs on state-changing auth routes. */
export function assertMutationMethod(method: string): void {
  if (!STATE_CHANGING_METHODS.has(method.toUpperCase())) {
    throw new AuthenticationError({
      kind: "csrf-rejected",
      status: 405,
      message: "Authentication state changes require a POST request.",
    });
  }
}

/**
 * Validates `Sec-Fetch-Site` and `Origin` (falling back to `Referer` when `Origin` is omitted)
 * against the configured trusted origins and the request's host origin.
 */
export function verifyTrustedOrigin(headers: HeaderLookup, options: CsrfOriginOptions = {}): void {
  const fetchSite = headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") {
    throw new AuthenticationError({ kind: "csrf-rejected" });
  }

  const allowedOrigins = new Set<string>();
  for (const configured of options.trustedOrigins ?? []) {
    const parsed = parseOrigin(configured);
    if (parsed === null) {
      throw new AuthenticationError({
        kind: "invalid-configuration",
        message: "Configured trusted origin is invalid.",
      });
    }
    allowedOrigins.add(parsed);
  }

  const hostOrigin = resolveRequestHostOrigin(headers, options);
  if (hostOrigin !== null) {
    allowedOrigins.add(hostOrigin);
    // In local non-production HTTP dev, also accept the matching localhost/127.0.0.1 host header
    // only when explicitly derived from the Host header itself (already added above).
  }

  if (allowedOrigins.size === 0) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
      message: "Unable to determine trusted application origin for CSRF verification.",
    });
  }

  const requestOrigin = parseOrigin(headers.get("origin")) ?? parseOrigin(headers.get("referer"));

  if (requestOrigin === null || !allowedOrigins.has(requestOrigin)) {
    throw new AuthenticationError({ kind: "csrf-rejected" });
  }
}

/**
 * Full CSRF check for cookie-authenticated Route Handlers (`login`, `logout`, `refresh`, and
 * state-changing BFF routes): enforces a mutation HTTP verb, Fetch Metadata + Origin allowlist,
 * and optional cryptographic CSRF token matching.
 */
export function verifyCsrfRequest(input: CsrfVerificationInput): void {
  assertMutationMethod(input.method);
  verifyTrustedOrigin(input.headers, input);

  if (input.requireToken === true) {
    const headerToken = input.headers.get(CSRF_HEADER_NAME)?.trim();
    const submitted = input.submittedToken ?? headerToken;
    const valid = verifyCsrfToken({
      cookieToken: input.cookieToken,
      submittedToken: submitted,
      secret: input.secret,
      sessionId: input.sessionId,
    });
    if (!valid) {
      throw new AuthenticationError({ kind: "csrf-rejected" });
    }
  }
}
