import type { HttpHooks } from "./types.ts";

/**
 * Optional client HTTP hooks. The `api` module ships a no-op; the `monitoring`
 * module overwrites this file when both are composed so metrics stay optional.
 */
export function resolveClientApiHooks(): HttpHooks | undefined {
  return undefined;
}
