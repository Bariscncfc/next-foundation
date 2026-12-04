// Response body handling.
//
// A body is read at most once, by exactly one of these helpers. Successful responses are consumed
// according to the requested parse mode; error bodies are read through a size cap, are only parsed
// when they claim to be JSON, and are never copied onto the `ApiError` (see errors.ts).
import { ApiError } from "./errors.ts";
import type { HttpMethod, ParseMode } from "./types.ts";

/** Error bodies larger than this are discarded unread (Problem Details documents are tiny). */
export const MAX_ERROR_BODY_BYTES = 64 * 1024;

/** Statuses that never have a body (RFC 9110). */
function hasNoBody(status: number, method: HttpMethod): boolean {
  return status === 204 || status === 205 || method === "HEAD";
}

/** `application/json` and structured suffixes such as `application/problem+json`. */
export function isJsonContentType(value: string | null): boolean {
  return value !== null && /^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(value.trim());
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // The connection is being released; a failure to cancel carries no useful information.
  }
}

/**
 * Consumes a successful response.
 *
 * - `json`: `undefined` for 204, 205, HEAD, and empty bodies; invalid JSON is a `parse` error.
 *   Content-Type is not required to be JSON: some backends omit or misreport it.
 * - `text`, `blob`, `arrayBuffer`: empty values for bodiless responses.
 * - `none`: the body is discarded unread.
 * - `raw`: the `Response` is returned untouched (the caller owns the body).
 */
export async function readResponseBody(
  response: Response,
  mode: ParseMode,
  method: HttpMethod,
): Promise<unknown> {
  if (mode === "raw") return response;
  if (mode === "none") {
    await discardBody(response);
    return undefined;
  }

  const bodiless = hasNoBody(response.status, method);
  switch (mode) {
    case "text":
      return bodiless ? "" : response.text();
    case "blob":
      return bodiless ? new Blob([]) : response.blob();
    case "arrayBuffer":
      return bodiless ? new ArrayBuffer(0) : response.arrayBuffer();
    case "json": {
      if (bodiless) return undefined;
      const text = await response.text();
      if (text.trim() === "") return undefined;
      try {
        const parsed: unknown = JSON.parse(text);
        return parsed;
      } catch (cause) {
        throw new ApiError({ kind: "parse", status: response.status, cause });
      }
    }
  }
}

/** Reads at most `maxBytes` of text. Returns `undefined` (and cancels the body) when exceeded. */
async function readCappedText(response: Response, maxBytes: number): Promise<string | undefined> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await discardBody(response);
    return undefined;
  }
  if (response.body === null) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        return undefined;
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

/**
 * Reads an error response body for normalization: parsed JSON for JSON content types, otherwise
 * `undefined` (the body is discarded). Never throws for malformed or oversized bodies; aborts
 * still propagate so that timeouts and cancellations are reported correctly.
 */
export async function readErrorBody(response: Response, method: HttpMethod): Promise<unknown> {
  if (
    hasNoBody(response.status, method) ||
    !isJsonContentType(response.headers.get("content-type"))
  ) {
    await discardBody(response);
    return undefined;
  }
  const text = await readCappedText(response, MAX_ERROR_BODY_BYTES);
  if (text === undefined || text.trim() === "") return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}
