import "server-only";

import { monitoringConfig } from "@/config/monitoring";
import type { HttpHooks } from "@/lib/api/types";
import { createApiMonitoringHooks } from "@/lib/monitoring/api-hooks";
import { serverLogger } from "@/lib/monitoring/logger.server";

export function createAuthApiMonitoringHooks(): HttpHooks {
  return createApiMonitoringHooks({
    getLogger: () => serverLogger,
    isEnabled: () => monitoringConfig.apiMetrics,
    redactUrls: true,
  });
}
