import {
  detectProjectPackageManager,
  isPackageManager as coreIsPackageManager,
  type NextFoundationJson,
  PACKAGE_MANAGERS,
  type PackageManager,
} from "@next-foundation/generator-core";

export { PACKAGE_MANAGERS, type PackageManager };

export function isPackageManager(value: string): value is PackageManager {
  return coreIsPackageManager(value);
}

/**
 * Resolve package manager for day-2 commands:
 * explicit flag → next-foundation.json / lockfile / packageManager field → user-agent → pnpm.
 */
export function resolvePackageManager(input: {
  explicit?: PackageManager;
  projectRoot: string;
  foundation?: NextFoundationJson;
  userAgent?: string;
}): PackageManager {
  if (input.explicit !== undefined) return input.explicit;

  const fromProject = detectProjectPackageManager(input.projectRoot, input.foundation);
  if (fromProject !== undefined) return fromProject;

  return detectInvokingPackageManager(input.userAgent);
}

export function detectInvokingPackageManager(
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
