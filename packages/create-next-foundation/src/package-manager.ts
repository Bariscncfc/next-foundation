import { isPackageManager as coreIsPackageManager } from "@next-foundation/generator-core";

import { PACKAGE_MANAGERS, type PackageManager } from "./types.js";

export function isPackageManager(value: string): value is PackageManager {
  return coreIsPackageManager(value) && (PACKAGE_MANAGERS as readonly string[]).includes(value);
}

/**
 * Detect the invoking package manager from `npm_config_user_agent`.
 * Falls back to `pnpm` (workspace primary) when unset or unrecognized.
 */
export function detectPackageManager(
  userAgent: string | undefined = process.env.npm_config_user_agent,
): PackageManager {
  if (!userAgent) return "pnpm";
  const agent = userAgent.toLowerCase();
  if (agent.includes("pnpm")) return "pnpm";
  if (agent.includes("yarn")) return "yarn";
  if (agent.includes("bun")) return "bun";
  if (agent.includes("npm")) return "npm";
  return "pnpm";
}
