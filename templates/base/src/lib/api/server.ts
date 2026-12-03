import "server-only";

import { serverEnv } from "@/config/env.server";
import { monitoringConfig } from "@/config/monitoring";
import { createApiMonitoringHooks } from "@/lib/monitoring/api-hooks";
import { serverLogger } from "@/lib/monitoring/logger.server";

import { invalidRequest } from "./errors.ts";
import { createHttpClient } from "./http-client.ts";

/**
 * HTTP client for the backend configured in `API_BASE_URL` (private, never sent to the browser).
 *
 * For Server Components, Server Actions, and Route Handlers. It is a process-wide singleton that
 * holds no per-request state: it never forwards incoming cookies or headers, so pass credentials
 * explicitly through `headers` on each call. `next` and `cache` options reach Next.js `fetch`.
 *
 * `API_BASE_URL` is optional for the application and validated on the first request.
 */
export const serverApi = createHttpClient({
  baseUrl: () => {
    const baseUrl = serverEnv.API_BASE_URL;
    if (baseUrl === undefined) {
      throw invalidRequest(
        "API_BASE_URL is not configured. Set it in .env.local to use serverApi (see .env.example).",
      );
    }
    return baseUrl;
  },
  hooks: createApiMonitoringHooks({
    getLogger: () => serverLogger,
    isEnabled: () => monitoringConfig.apiMetrics,
    redactUrls: true,
  }),
});
