import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import {
  type NextFoundationJson,
  sha256Hex,
  stringifyNextFoundationJson,
} from "./emit-foundation-json.js";
import { isPackageManager, type PackageManager } from "./package-manager.js";

const foundationFileSchema = z.object({
  path: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i, "Expected a SHA-256 hex digest"),
});

export const nextFoundationJsonSchema = z.object({
  version: z.string().min(1),
  profile: z.string().nullable(),
  modules: z.array(z.string().min(1)),
  packageManager: z.string().optional(),
  createdAt: z.string().min(1),
  files: z.array(foundationFileSchema),
});

export class ProjectManifestError extends Error {
  readonly code: "missing" | "invalid" | "incompatible-version";

  constructor(code: ProjectManifestError["code"], message: string) {
    super(message);
    this.name = "ProjectManifestError";
    this.code = code;
  }
}

export type LoadedProjectManifest = {
  absolutePath: string;
  projectRoot: string;
  data: NextFoundationJson;
  managedHashes: Map<string, string>;
};

/** Locate `next-foundation.json` by walking up from `startDir`. */
export function findProjectRoot(startDir: string = process.cwd()): string | null {
  let current = path.resolve(startDir);
  for (;;) {
    const candidate = path.join(current, "next-foundation.json");
    if (existsSync(candidate)) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export function loadProjectManifest(projectRoot: string): LoadedProjectManifest {
  const absolutePath = path.join(path.resolve(projectRoot), "next-foundation.json");
  if (!existsSync(absolutePath)) {
    throw new ProjectManifestError(
      "missing",
      `No next-foundation.json found in "${projectRoot}". Run this command inside a Next Foundation project.`,
    );
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch (error) {
    throw new ProjectManifestError(
      "invalid",
      `Could not parse next-foundation.json: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const parsed = nextFoundationJsonSchema.safeParse(raw);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new ProjectManifestError("invalid", `Invalid next-foundation.json — ${detail}`);
  }

  const modules = [...new Set(parsed.data.modules)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const files = [...parsed.data.files].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  const data: NextFoundationJson = {
    version: parsed.data.version,
    profile: parsed.data.profile,
    modules,
    ...(parsed.data.packageManager !== undefined
      ? { packageManager: parsed.data.packageManager }
      : {}),
    createdAt: parsed.data.createdAt,
    files,
  };

  const managedHashes = new Map<string, string>();
  for (const file of files) {
    managedHashes.set(file.path, file.sha256.toLowerCase());
  }

  return {
    absolutePath,
    projectRoot: path.resolve(projectRoot),
    data,
    managedHashes,
  };
}

/**
 * Reject incompatible CLI / project foundation versions.
 * Same major is allowed (including 0.x development builds). Higher project major fails.
 */
export function assertCompatibleFoundationVersion(
  projectVersion: string,
  cliVersion: string,
): void {
  const projectMajor = parseMajor(projectVersion);
  const cliMajor = parseMajor(cliVersion);
  if (projectMajor === null || cliMajor === null) {
    throw new ProjectManifestError(
      "incompatible-version",
      `Cannot compare foundation versions (project=${projectVersion}, cli=${cliVersion}).`,
    );
  }
  if (projectMajor > cliMajor) {
    throw new ProjectManifestError(
      "incompatible-version",
      `Project foundationVersion ${projectVersion} requires a newer next-foundation-cli (current ${cliVersion}).`,
    );
  }
}

export function detectProjectPackageManager(
  projectRoot: string,
  foundation?: NextFoundationJson,
): PackageManager | undefined {
  if (foundation?.packageManager !== undefined && isPackageManager(foundation.packageManager)) {
    return foundation.packageManager;
  }

  const lockfiles: Array<{ file: string; manager: PackageManager }> = [
    { file: "pnpm-lock.yaml", manager: "pnpm" },
    { file: "yarn.lock", manager: "yarn" },
    { file: "bun.lock", manager: "bun" },
    { file: "bun.lockb", manager: "bun" },
    { file: "package-lock.json", manager: "npm" },
  ];
  for (const entry of lockfiles) {
    if (existsSync(path.join(projectRoot, entry.file))) return entry.manager;
  }

  const packageJsonPath = path.join(projectRoot, "package.json");
  if (existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
        packageManager?: string;
      };
      const field = pkg.packageManager;
      if (typeof field === "string") {
        const name = field.split("@")[0];
        if (name !== undefined && isPackageManager(name)) return name;
      }
    } catch {
      // ignore malformed package.json; caller can still require --pm
    }
  }

  return undefined;
}

export function fileMatchesManagedHash(
  content: string | Buffer,
  expectedSha256: string | undefined,
): boolean {
  if (expectedSha256 === undefined) return false;
  return sha256Hex(content).toLowerCase() === expectedSha256.toLowerCase();
}

export function serializeProjectManifest(data: NextFoundationJson): string {
  return stringifyNextFoundationJson(data);
}

function parseMajor(version: string): number | null {
  const match = /^(\d+)\./.exec(version.trim());
  if (match === null || match[1] === undefined) return null;
  return Number.parseInt(match[1], 10);
}
