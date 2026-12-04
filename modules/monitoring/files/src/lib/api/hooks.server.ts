import { monitoringConfig } from "@/config/monitoring";
import { createApiMonitoringHooks } from "@/lib/monitoring/api-hooks";
import { serverLogger } from "@/lib/monitoring/logger.server";

import type { HttpHooks } from "./types.ts";

/**
 * Monitoring-backed server hooks. Composed over `hooks.server.ts` when the
 * `monitoring` module is selected alongside `api`.
 */
export function resolveServerApiHooks(): HttpHooks | undefined {
  return createApiMonitoringHooks({
    getLogger: () => serverLogger,
    isEnabled: () => monitoringConfig.apiMetrics,
    redactUrls: true,
  });
}
