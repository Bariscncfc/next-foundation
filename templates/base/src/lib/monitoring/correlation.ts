// Request and correlation identifiers. Shared by the Proxy, the P6 HTTP client, and the structured
// logger. Values are validated with the same grammar the HTTP client accepts on responses so a
// forged or oversized header never becomes a log field or error reference.
import { readRequestId } from "@/lib/api/errors";

/** Incoming and outgoing correlation header. Matches the HTTP client default. */
export const REQUEST_ID_HEADER = "x-request-id";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

/** Creates a new correlation id (UUID). Safe in Node and the Edge runtime. */
export function createRequestId(): string {
  return crypto.randomUUID();
}

/** Returns a validated request id, or `undefined` when the value is missing or unsafe. */
export function parseRequestId(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = value.trim();
  return REQUEST_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

/**
 * Ensures the request carries a valid `x-request-id`, generating one when missing or unsafe.
 * Replaces a client-supplied invalid value so downstream code can trust the header.
 */
export function ensureRequestIdHeader(request: { readonly headers: Headers }): string {
  const existing = readRequestId(request.headers, REQUEST_ID_HEADER);
  if (existing !== undefined) return existing;
  const id = createRequestId();
  request.headers.set(REQUEST_ID_HEADER, id);
  return id;
}

/** Validated `x-request-id` from an incoming request, if present. */
export function requestIdFromHeaders(headers: Headers): string | undefined {
  return readRequestId(headers, REQUEST_ID_HEADER);
}
