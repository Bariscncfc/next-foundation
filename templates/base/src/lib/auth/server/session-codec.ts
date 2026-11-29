import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { z } from "zod";

import { AuthenticationError } from "../errors";
import type { Session } from "../types";
import { authUserSchema, isoTimestampSchema, sanitizeAuthUser } from "../types";

/**
 * Maximum encoded session cookie value size in UTF-8 bytes.
 *
 * Browsers enforce a ~4096-byte budget per cookie including name and attributes
 * (`__Host-nf_session=...; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=...; Expires=...`).
 * Keeping the value at or below 3800 bytes leaves safe headroom for attributes. When backend
 * tokens exceed this ceiling, configure an external `SessionStore` or use `"opaque"` sessions.
 */
export const MAX_COOKIE_VALUE_BYTES = 3800;

const MIN_SECRET_LENGTH = 32;
const AES_IV_BYTES = 12;
const AES_TAG_BYTES = 16;
const ENVELOPE_VERSION = "v1";
const OPAQUE_HANDLE_PATTERN = /^[A-Za-z0-9._~-]{16,512}$/;

const storedCredentialsSchema = z.object({
  sessionId: z.string().min(1).max(512).optional(),
  accessToken: z.string().min(1).max(4096).optional(),
  refreshToken: z.string().min(1).max(4096).optional(),
  accessTokenExpiresAt: isoTimestampSchema.optional(),
  refreshTokenExpiresAt: isoTimestampSchema.optional(),
});

const storedSessionSchema = z.object({
  v: z.literal(1),
  session: z.object({
    id: z.string().regex(OPAQUE_HANDLE_PATTERN),
    user: authUserSchema,
    issuedAt: isoTimestampSchema,
    expiresAt: isoTimestampSchema,
    credentials: storedCredentialsSchema.optional(),
  }),
});

function assertSecretStrength(secret: string | undefined): string {
  if (typeof secret !== "string" || secret.length < MIN_SECRET_LENGTH) {
    throw new AuthenticationError({
      kind: "invalid-configuration",
      message: "AUTH_SECRET must be configured with at least 32 characters.",
    });
  }
  return secret;
}

function deriveSubkey(secret: string, purpose: string): Buffer {
  const validSecret = assertSecretStrength(secret);
  const derived = hkdfSync(
    "sha256",
    Buffer.from(validSecret, "utf8"),
    Buffer.alloc(0),
    Buffer.from(`next-foundation:${purpose}`, "utf8"),
    32,
  );
  return Buffer.from(derived);
}

/** Generates a 256-bit cryptographically random URL-safe session identifier. */
export function generateOpaqueSessionId(): string {
  return randomBytes(32).toString("base64url");
}

/** Validates that a candidate string is a well-formed opaque session handle. */
export function isValidOpaqueSessionId(value: unknown): value is string {
  return typeof value === "string" && OPAQUE_HANDLE_PATTERN.test(value);
}

/**
 * Encrypts and authenticates a server `Session` record using NIST SP 800-38D AES-256-GCM with an
 * HKDF-SHA256 subkey and `cookieName` bound in Additional Authenticated Data (AAD) so cookies
 * cannot be transplanted across cookie names.
 */
export function sealSessionCookie(session: Session, secret: string, cookieName: string): string {
  const key = deriveSubkey(secret, "session-aead-v1");
  const iv = randomBytes(AES_IV_BYTES);
  const aad = Buffer.from(`${ENVELOPE_VERSION}:${cookieName}`, "utf8");

  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: AES_TAG_BYTES });
  cipher.setAAD(aad);

  const plaintext = JSON.stringify({ v: 1, session });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  const encoded = `${ENVELOPE_VERSION}.${iv.toString("base64url")}.${encrypted.toString("base64url")}.${tag.toString("base64url")}`;

  if (Buffer.byteLength(encoded, "utf8") > MAX_COOKIE_VALUE_BYTES) {
    throw new AuthenticationError({ kind: "session-too-large" });
  }

  return encoded;
}

/**
 * Verifies and decrypts a sealed session cookie. Returns `null` on any tampering, wrong cookie
 * name, expired/rotated secret, malformed base64url, or schema violation.
 */
export function unsealSessionCookie(
  encoded: string,
  secret: string,
  cookieName: string,
): Session | null {
  if (
    typeof encoded !== "string" ||
    encoded.length === 0 ||
    Buffer.byteLength(encoded, "utf8") > MAX_COOKIE_VALUE_BYTES + 256
  ) {
    return null;
  }

  const parts = encoded.split(".");
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) return null;

  const [, ivPart, cipherPart, tagPart] = parts;
  if (!ivPart || !cipherPart || !tagPart) return null;

  const key = deriveSubkey(secret, "session-aead-v1");
  try {
    const iv = Buffer.from(ivPart, "base64url");
    const ciphertext = Buffer.from(cipherPart, "base64url");
    const tag = Buffer.from(tagPart, "base64url");
    if (iv.length !== AES_IV_BYTES || tag.length !== AES_TAG_BYTES || ciphertext.length === 0) {
      return null;
    }

    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: AES_TAG_BYTES });
    decipher.setAAD(Buffer.from(`${ENVELOPE_VERSION}:${cookieName}`, "utf8"));
    decipher.setAuthTag(tag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      "utf8",
    );
    const parsedJson: unknown = JSON.parse(decrypted);
    const validated = storedSessionSchema.safeParse(parsedJson);
    if (!validated.success) return null;

    const record = validated.data.session;
    return {
      id: record.id,
      user: sanitizeAuthUser(record.user),
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
      ...(record.credentials === undefined ? {} : { credentials: record.credentials }),
    };
  } catch {
    return null;
  }
}

/**
 * Encodes an opaque session handle for `"opaque"` or `SessionStore` cookies.
 * When `secret` is provided, binds the handle to `cookieName` with HMAC-SHA256.
 */
export function encodeOpaqueCookieValue(
  sessionId: string,
  options: { readonly secret?: string; readonly cookieName: string },
): string {
  if (!isValidOpaqueSessionId(sessionId)) {
    throw new AuthenticationError({ kind: "unexpected" });
  }
  if (options.secret === undefined) {
    return sessionId;
  }
  const key = deriveSubkey(options.secret, "opaque-hmac-v1");
  const mac = createHmac("sha256", key)
    .update(`${ENVELOPE_VERSION}:${options.cookieName}:${sessionId}`, "utf8")
    .digest("base64url");
  return `${ENVELOPE_VERSION}.${sessionId}.${mac}`;
}

/**
 * Decodes and (when `secret` is configured) verifies an opaque session handle in constant time.
 */
export function decodeOpaqueCookieValue(
  raw: string,
  options: { readonly secret?: string; readonly cookieName: string },
): string | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 1024) return null;

  if (options.secret === undefined) {
    return isValidOpaqueSessionId(raw) ? raw : null;
  }

  const parts = raw.split(".");
  if (parts.length !== 3 || parts[0] !== ENVELOPE_VERSION) return null;
  const [, sessionId, providedMac] = parts;
  if (!isValidOpaqueSessionId(sessionId) || !providedMac) return null;

  const key = deriveSubkey(options.secret, "opaque-hmac-v1");
  const expected = createHmac("sha256", key)
    .update(`${ENVELOPE_VERSION}:${options.cookieName}:${sessionId}`, "utf8")
    .digest();

  let provided: Buffer;
  try {
    provided = Buffer.from(providedMac, "base64url");
  } catch {
    return null;
  }

  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return null;
  }

  return sessionId;
}
