import { createApiMonitoringHooks } from "@/lib/monitoring/api-hooks";
import { clientLogger } from "@/lib/monitoring/logger.client";

import type { HttpHooks } from "./types.ts";

/**
 * Monitoring-backed client hooks. Composed over `hooks.client.ts` when the
 * `monitoring` module is selected alongside `api`.
 */
export function resolveClientApiHooks(): HttpHooks | undefined {
  return createApiMonitoringHooks({
    getLogger: () => clientLogger,
    // Client metrics stay on unless explicitly disabled; URLs are path-only (no query).
    isEnabled: () => process.env.NEXT_PUBLIC_API_METRICS !== "false",
    redactUrls: false,
  });
}
