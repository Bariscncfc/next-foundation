import { clientEnv } from "@/config/env.client";
import { createApiMonitoringHooks } from "@/lib/monitoring/api-hooks";
import { clientLogger } from "@/lib/monitoring/logger.client";

import { invalidRequest } from "./errors.ts";
import { createHttpClient } from "./http-client.ts";

/**
 * Resolves `NEXT_PUBLIC_API_BASE_URL`: an absolute `http(s)` URL (direct browser requests, subject
 * to CORS) or a root-relative path such as `/api` (same origin, resolved in the browser).
 */
function resolveBaseUrl(): string {
  const configured = clientEnv.NEXT_PUBLIC_API_BASE_URL;
  if (configured === undefined) {
    throw invalidRequest(
      "NEXT_PUBLIC_API_BASE_URL is not configured. Set it in .env.local to use clientApi (see .env.example).",
    );
  }
  if (!configured.startsWith("/")) return configured;
  if (typeof window === "undefined") {
    throw invalidRequest(
      "A same-origin NEXT_PUBLIC_API_BASE_URL can only be resolved in the browser. Call clientApi from effects or event handlers, or use serverApi on the server.",
    );
  }
  return new URL(configured, window.location.origin).toString();
}

/**
 * HTTP client for the backend configured in `NEXT_PUBLIC_API_BASE_URL`, which is public and inlined
 * into the browser bundle at build time. It uses no server-only configuration and holds no
 * credentials: browser credentials behavior is the native `fetch` default (`credentials` is
 * `same-origin`). Call it from effects, event handlers, and (later) query functions.
 *
 * `NEXT_PUBLIC_API_BASE_URL` is optional for the application and validated on the first request.
 */
export const clientApi = createHttpClient({
  baseUrl: resolveBaseUrl,
  hooks: createApiMonitoringHooks({
    getLogger: () => clientLogger,
    // Client metrics stay on unless explicitly disabled; URLs are path-only (no query).
    isEnabled: () => process.env.NEXT_PUBLIC_API_METRICS !== "false",
    redactUrls: false,
  }),
});
