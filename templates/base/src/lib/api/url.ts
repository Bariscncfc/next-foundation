// URL construction for the HTTP client.
//
// The base URL is the only origin a client ever talks to: endpoints are relative paths inside the
// base URL's path prefix. Absolute URLs, protocol-relative URLs, backslashes, fragments, and dot
// segments are rejected, so an endpoint (even one built from user input) cannot redirect a request
// to another host or climb out of the API prefix. This is a path guard, not SSRF protection: it
// cannot stop a backend from redirecting elsewhere, and it does not inspect resolved IP addresses.
import { invalidRequest } from "./errors.ts";
import type { QueryParams, QueryPrimitive } from "./types.ts";

export interface BaseUrl {
  readonly origin: string;
  /** Path prefix without a trailing slash; empty for the root. */
  readonly pathname: string;
}

/** Validates a base URL: absolute `http(s)`, no credentials, no query string, no fragment. */
export function parseBaseUrl(value: string): BaseUrl {
  let url: URL;
  try {
    url = new URL(value);
  } catch (cause) {
    throw invalidRequest("The API base URL must be an absolute http(s) URL.", cause);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw invalidRequest("The API base URL must use the http or https protocol.");
  }
  if (url.username !== "" || url.password !== "") {
    throw invalidRequest("The API base URL must not contain credentials. Use headers instead.");
  }
  if (url.search !== "" || url.hash !== "") {
    throw invalidRequest("The API base URL must not contain a query string or fragment.");
  }
  return { origin: url.origin, pathname: url.pathname.replace(/\/+$/, "") };
}

const FORBIDDEN_ENDPOINT_CHARACTERS = /[\u0000-\u0020\u007f\\]/;
const URL_SCHEME = /^[a-zA-Z][a-zA-Z\d+.-]*:/;

function isQueryArray(
  value: QueryPrimitive | readonly QueryPrimitive[],
): value is readonly QueryPrimitive[] {
  return Array.isArray(value);
}

function toValues(value: QueryPrimitive | readonly QueryPrimitive[]): readonly QueryPrimitive[] {
  return isQueryArray(value) ? value : [value];
}

function serializeQueryValue(value: QueryPrimitive): string | undefined {
  if (value === null || value === undefined) return undefined;
  switch (typeof value) {
    case "string":
      return value;
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) {
        throw invalidRequest("Query parameter numbers must be finite.");
      }
      return String(value);
    default:
      throw invalidRequest(
        "Query parameter values must be strings, numbers, booleans, null, undefined, or arrays of them.",
      );
  }
}

/**
 * Resolves `endpoint` against `base` and appends `query`.
 *
 * - The endpoint is a relative path with an optional query string (`/users?active=true`). A leading
 *   slash is optional; repeated slashes collapse; a trailing slash is preserved.
 * - Callers must percent-encode dynamic path segments (`encodeURIComponent`). Dot segments are
 *   rejected even when encoded.
 * - Query keys in `query` and in the endpoint's own query string must not overlap (rejected).
 *   Arrays become repeated keys (`tag=a&tag=b`), `null` and `undefined` are omitted, empty arrays
 *   produce nothing, booleans become `true`/`false`.
 */
export function buildUrl(base: BaseUrl, endpoint: string, query?: QueryParams): string {
  if (typeof endpoint !== "string") {
    throw invalidRequest("The endpoint must be a string.");
  }
  if (FORBIDDEN_ENDPOINT_CHARACTERS.test(endpoint)) {
    throw invalidRequest(
      "The endpoint must not contain whitespace, control characters, or backslashes. Percent-encode them.",
    );
  }
  if (endpoint.startsWith("//")) {
    throw invalidRequest("Protocol-relative endpoints are not allowed.");
  }
  if (URL_SCHEME.test(endpoint)) {
    throw invalidRequest(
      "Absolute endpoints are not allowed: pass a path relative to the base URL (start it with a slash if it contains a colon).",
    );
  }
  if (endpoint.includes("#")) {
    throw invalidRequest("Endpoints must not contain a fragment.");
  }

  const queryStart = endpoint.indexOf("?");
  const pathPart = queryStart === -1 ? endpoint : endpoint.slice(0, queryStart);
  const searchPart = queryStart === -1 ? "" : endpoint.slice(queryStart + 1);

  const segments = pathPart.split("/").filter((segment) => segment !== "");
  for (const segment of segments) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch (cause) {
      throw invalidRequest("The endpoint contains invalid percent-encoding.", cause);
    }
    if (decoded === "." || decoded === "..") {
      throw invalidRequest("The endpoint must not contain dot segments.");
    }
  }

  const path =
    segments.length === 0 ? "" : `/${segments.join("/")}${pathPart.endsWith("/") ? "/" : ""}`;

  let url: URL;
  try {
    url = new URL(`${base.origin}${base.pathname}${path}`);
  } catch (cause) {
    throw invalidRequest("The endpoint could not be resolved against the base URL.", cause);
  }

  // Defense in depth: the checks above make these unreachable for valid input.
  const withinPrefix =
    url.pathname === base.pathname ||
    url.pathname.startsWith(`${base.pathname}/`) ||
    base.pathname === "";
  if (url.origin !== base.origin || !withinPrefix) {
    throw invalidRequest("The endpoint resolves outside the configured API base URL.");
  }

  const params = new URLSearchParams(searchPart);
  if (query !== undefined) {
    const existing = new Set(params.keys());
    for (const [key, value] of Object.entries(query)) {
      const serialized = toValues(value)
        .map(serializeQueryValue)
        .filter((item): item is string => item !== undefined);
      if (serialized.length === 0) continue;
      if (existing.has(key)) {
        throw invalidRequest(
          "A query parameter is defined both in the endpoint and in the query option.",
        );
      }
      for (const item of serialized) params.append(key, item);
    }
  }
  url.search = params.toString();
  return url.toString();
}
