import "server-only";

import type { HttpHooks } from "@/lib/api/types";

/** No-op monitoring hooks. Overwritten when the `monitoring` module is selected. */
export function createAuthApiMonitoringHooks(): HttpHooks | undefined {
  return undefined;
}
