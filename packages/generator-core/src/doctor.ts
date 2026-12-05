import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import type { LoadedModuleCatalog } from "./load-catalog.js";
import { assertSafeProjectPath } from "./path-safety.js";
import {
  assertCompatibleFoundationVersion,
  detectProjectPackageManager,
  type LoadedProjectManifest,
  ProjectManifestError,
} from "./project-manifest.js";

export type DoctorSeverity = "error" | "warning" | "info";

export type DoctorDiagnostic = {
  id: string;
  severity: DoctorSeverity;
  message: string;
  hint?: string;
  path?: string;
};

export type DoctorReport = {
  projectRoot: string;
  ok: boolean;
  errorCount: number;
  warningCount: number;
  diagnostics: DoctorDiagnostic[];
};

export type RunDoctorInput = {
  projectRoot: string;
  manifest: LoadedProjectManifest;
  catalog: LoadedModuleCatalog;
  /** CLI package version for compatibility checks. */
  cliVersion: string;
  /** Override detected Node version (tests). */
  nodeVersion?: string;
};

function push(diagnostics: DoctorDiagnostic[], diagnostic: DoctorDiagnostic): void {
  diagnostics.push(diagnostic);
}

function readJson(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function parseNodeMajorMinor(version: string): { major: number; minor: number } | null {
  const match = /^v?(\d+)\.(\d+)/.exec(version.trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]) };
}

/** Extract KEY names from a dotenv-style file without returning secret values. */
export function listEnvExampleKeys(exampleContents: string): string[] {
  const keys: string[] = [];
  for (const line of exampleContents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (/^[A-Z][A-Z0-9_]*$/.test(key)) keys.push(key);
  }
  return [...new Set(keys)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function walkTsFiles(root: string, relativeDir: string, out: string[]): void {
  const absolute = path.join(root, relativeDir);
  if (!existsSync(absolute)) return;
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const rel = path.posix.join(relativeDir.split(path.sep).join("/"), entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walkTsFiles(root, rel, out);
      continue;
    }
    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(rel);
    }
  }
}

/**
 * Lightweight cross-feature import scan. Flags deep or barrel imports from another feature.
 */
export function findCrossFeatureImports(
  projectRoot: string,
): Array<{ file: string; importPath: string; fromFeature: string; toFeature: string }> {
  const featuresRoot = path.join(projectRoot, "src", "features");
  if (!existsSync(featuresRoot)) return [];
  const featureIds = readdirSync(featuresRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const featureSet = new Set(featureIds);
  const findings: Array<{
    file: string;
    importPath: string;
    fromFeature: string;
    toFeature: string;
  }> = [];

  for (const feature of featureIds) {
    const files: string[] = [];
    walkTsFiles(projectRoot, path.join("src", "features", feature), files);
    for (const file of files) {
      let source: string;
      try {
        source = readFileSync(path.join(projectRoot, file), "utf8");
      } catch {
        continue;
      }
      const importRe =
        /(?:from\s+|import\s*\()\s*["'](@\/features\/([a-z0-9-]+)(?:\/[^"']*)?|\.\.\/(?!\.)[^"']*features\/([a-z0-9-]+)[^"']*)["']/g;
      let match: RegExpExecArray | null;
      while ((match = importRe.exec(source)) !== null) {
        const importPath = match[1] ?? "";
        const toFeature = match[2] ?? match[3] ?? "";
        if (!toFeature || toFeature === feature) continue;
        if (!featureSet.has(toFeature)) continue;
        findings.push({ file, importPath, fromFeature: feature, toFeature });
      }
    }
  }
  return findings;
}

/**
 * Read-only project health diagnostics. Never prints or returns environment secret values.
 */
export function runDoctor(input: RunDoctorInput): DoctorReport {
  const diagnostics: DoctorDiagnostic[] = [];
  const { projectRoot, manifest, catalog, cliVersion } = input;

  // --- Runtime compatibility ---
  const nodeVersion = input.nodeVersion ?? process.version;
  const parsedNode = parseNodeMajorMinor(nodeVersion);
  if (parsedNode === null) {
    push(diagnostics, {
      id: "runtime.node-parse",
      severity: "warning",
      message: `Could not parse Node.js version "${nodeVersion}".`,
      hint: "Use Node.js >= 24.11.0 as required by Next Foundation.",
    });
  } else if (parsedNode.major < 24 || (parsedNode.major === 24 && parsedNode.minor < 11)) {
    push(diagnostics, {
      id: "runtime.node",
      severity: "error",
      message: `Node.js ${nodeVersion} is below the required >= 24.11.0.`,
      hint: "Upgrade Node.js (see engines in package.json / AGENTS docs).",
    });
  } else {
    push(diagnostics, {
      id: "runtime.node",
      severity: "info",
      message: `Node.js ${nodeVersion} satisfies >= 24.11.0.`,
    });
  }

  const packageJsonPath = path.join(projectRoot, "package.json");
  if (!existsSync(packageJsonPath)) {
    push(diagnostics, {
      id: "project.package-json",
      severity: "error",
      message: "package.json is missing.",
      path: "package.json",
      hint: "Restore package.json or recreate the project with create-next-foundation.",
    });
  } else {
    push(diagnostics, {
      id: "project.package-json",
      severity: "info",
      message: "package.json present.",
      path: "package.json",
    });
  }

  const detectedPm = detectProjectPackageManager(projectRoot);
  if (detectedPm) {
    push(diagnostics, {
      id: "runtime.package-manager",
      severity: "info",
      message: `Detected package manager: ${detectedPm}.`,
    });
  } else {
    push(diagnostics, {
      id: "runtime.package-manager",
      severity: "warning",
      message: "No lockfile detected (pnpm/npm/yarn/bun).",
      hint: "Run a package manager install so day-2 commands can detect the correct tool.",
    });
  }

  // --- Project metadata ---
  try {
    assertCompatibleFoundationVersion(manifest.data.version, cliVersion);
    push(diagnostics, {
      id: "metadata.version",
      severity: "info",
      message: `Foundation version ${manifest.data.version} is compatible with CLI ${cliVersion}.`,
      path: "next-foundation.json",
    });
  } catch (error) {
    push(diagnostics, {
      id: "metadata.version",
      severity: "error",
      message:
        error instanceof ProjectManifestError || error instanceof Error
          ? error.message
          : String(error),
      path: "next-foundation.json",
      hint: "Use a matching next-foundation-cli major version, or recreate the project.",
    });
  }

  if (!Array.isArray(manifest.data.modules)) {
    push(diagnostics, {
      id: "metadata.modules",
      severity: "error",
      message: "next-foundation.json modules list is invalid.",
      path: "next-foundation.json",
    });
  } else {
    push(diagnostics, {
      id: "metadata.modules",
      severity: "info",
      message: `Installed modules (${manifest.data.modules.length}): ${
        manifest.data.modules.length === 0 ? "(none)" : manifest.data.modules.join(", ")
      }.`,
      path: "next-foundation.json",
    });
  }

  // --- Dependencies & module integration ---
  const packageJson = existsSync(packageJsonPath)
    ? (readJson(packageJsonPath) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      } | null)
    : null;
  const installedPackages = new Set([
    ...Object.keys(packageJson?.dependencies ?? {}),
    ...Object.keys(packageJson?.devDependencies ?? {}),
  ]);

  for (const moduleId of manifest.data.modules) {
    const mod = catalog.manifests.get(moduleId);
    if (!mod) {
      push(diagnostics, {
        id: `module.${moduleId}.unknown`,
        severity: "error",
        message: `Installed module "${moduleId}" is not in the CLI catalog.`,
        path: "next-foundation.json",
        hint: "Update next-foundation-cli or remove the unknown module id from next-foundation.json.",
      });
      continue;
    }

    for (const required of mod.validation.requiredFiles) {
      let absolute: string;
      try {
        absolute = assertSafeProjectPath(projectRoot, required);
      } catch {
        push(diagnostics, {
          id: `module.${moduleId}.file-unsafe`,
          severity: "error",
          message: `Module "${moduleId}" declares an unsafe required path: ${required}`,
        });
        continue;
      }
      if (!existsSync(absolute) || !statSync(absolute).isFile()) {
        push(diagnostics, {
          id: `module.${moduleId}.file`,
          severity: "error",
          message: `Missing required file for module "${moduleId}": ${required}`,
          path: required,
          hint: `Re-add the module: next-foundation-cli add ${moduleId}`,
        });
      }
    }

    for (const pkg of mod.validation.requiredPackages) {
      if (!installedPackages.has(pkg)) {
        push(diagnostics, {
          id: `module.${moduleId}.package`,
          severity: "error",
          message: `Missing required package "${pkg}" for module "${moduleId}".`,
          path: "package.json",
          hint: "Run package manager install, or re-add the module so dependencies are merged.",
        });
      }
    }
  }

  // --- Environment configuration (keys only — never values) ---
  const examplePath = path.join(projectRoot, ".env.example");
  const exampleKeys = existsSync(examplePath)
    ? listEnvExampleKeys(readFileSync(examplePath, "utf8"))
    : [];
  if (!existsSync(examplePath)) {
    push(diagnostics, {
      id: "env.example",
      severity: "warning",
      message: ".env.example is missing.",
      path: ".env.example",
      hint: "Restore .env.example so required keys are documented without committing secrets.",
    });
  } else {
    push(diagnostics, {
      id: "env.example",
      severity: "info",
      message: `.env.example lists ${exampleKeys.length} key(s).`,
      path: ".env.example",
    });
  }

  const exampleKeySet = new Set(exampleKeys);
  for (const moduleId of manifest.data.modules) {
    const mod = catalog.manifests.get(moduleId);
    if (!mod) continue;
    for (const envVar of mod.envVars) {
      if (!exampleKeySet.has(envVar.key)) {
        push(diagnostics, {
          id: `env.missing.${envVar.key}`,
          severity: envVar.required ? "error" : "warning",
          message: `Module "${moduleId}" expects ${envVar.key} in .env.example (${envVar.scope}).`,
          path: ".env.example",
          hint: "Add the key name to .env.example with a non-secret placeholder (never commit real secrets).",
        });
      }
      if (envVar.scope === "server" && envVar.key.startsWith("NEXT_PUBLIC_")) {
        push(diagnostics, {
          id: `env.scope.${envVar.key}`,
          severity: "warning",
          message: `Server-scoped env var ${envVar.key} uses the NEXT_PUBLIC_ prefix.`,
          hint: "Public keys are exposed to the browser; keep secrets on server-only names.",
        });
      }
      if (envVar.scope === "client" && !envVar.key.startsWith("NEXT_PUBLIC_")) {
        push(diagnostics, {
          id: `env.scope.${envVar.key}`,
          severity: "warning",
          message: `Client-scoped env var ${envVar.key} is missing the NEXT_PUBLIC_ prefix.`,
          hint: "Client-visible configuration must use NEXT_PUBLIC_* names.",
        });
      }
    }
  }

  // Do not read `.env` contents into diagnostics (secret exposure). Only note presence.
  if (existsSync(path.join(projectRoot, ".env"))) {
    push(diagnostics, {
      id: "env.local-present",
      severity: "info",
      message: "A local .env file is present (contents not inspected).",
      hint: "Ensure .env stays gitignored and is never printed by tooling.",
    });
  }

  // --- TypeScript strictness ---
  const tsconfigPath = path.join(projectRoot, "tsconfig.json");
  if (!existsSync(tsconfigPath)) {
    push(diagnostics, {
      id: "tsconfig.missing",
      severity: "error",
      message: "tsconfig.json is missing.",
      path: "tsconfig.json",
    });
  } else {
    const tsconfig = readJson(tsconfigPath) as {
      compilerOptions?: { strict?: boolean };
    } | null;
    if (tsconfig?.compilerOptions?.strict === true) {
      push(diagnostics, {
        id: "tsconfig.strict",
        severity: "info",
        message: "TypeScript strict mode is enabled.",
        path: "tsconfig.json",
      });
    } else {
      push(diagnostics, {
        id: "tsconfig.strict",
        severity: "error",
        message: "TypeScript compilerOptions.strict is not true.",
        path: "tsconfig.json",
        hint: 'Set "strict": true in tsconfig.json compilerOptions.',
      });
    }
  }

  // --- Architecture boundaries (lightweight) ---
  const cross = findCrossFeatureImports(projectRoot);
  if (cross.length === 0) {
    push(diagnostics, {
      id: "architecture.cross-feature",
      severity: "info",
      message: "No cross-feature imports detected under src/features.",
    });
  } else {
    for (const finding of cross.slice(0, 20)) {
      push(diagnostics, {
        id: "architecture.cross-feature",
        severity: "error",
        message: `Feature "${finding.fromFeature}" imports feature "${finding.toFeature}" (${finding.importPath}).`,
        path: finding.file,
        hint: "Share contracts via src/types, src/services, or src/components/shared — never import across features.",
      });
    }
    if (cross.length > 20) {
      push(diagnostics, {
        id: "architecture.cross-feature.truncated",
        severity: "warning",
        message: `${cross.length - 20} additional cross-feature import(s) omitted.`,
      });
    }
  }

  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warningCount = diagnostics.filter((d) => d.severity === "warning").length;

  return {
    projectRoot,
    ok: errorCount === 0,
    errorCount,
    warningCount,
    diagnostics,
  };
}
