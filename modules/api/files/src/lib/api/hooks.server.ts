import type { HttpHooks } from "./types.ts";

/**
 * Optional server HTTP hooks. The `api` module ships a no-op; the `monitoring`
 * module overwrites this file when both are composed so metrics stay optional.
 */
export function resolveServerApiHooks(): HttpHooks | undefined {
  return undefined;
}
