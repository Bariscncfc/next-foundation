import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { conditionSatisfied as conditionSatisfiedShared } from "./condition.js";
import { buildNextFoundationJson, stringifyNextFoundationJson } from "./emit-foundation-json.js";
import type { LoadedModuleCatalog } from "./load-catalog.js";
import type { LoadedProfileCatalog } from "./load-profiles.js";
import type { ModuleManifest } from "./manifest.js";
import { mergeEnvFromModules } from "./merge-env.js";
import { restorePackedGitignoreNames } from "./packed-gitignore.js";
import { assertSafeProjectPath } from "./path-safety.js";
import type { ProfileId } from "./profile.js";
import { resolveModules } from "./resolve.js";
import { resolveProfile } from "./resolve-profile.js";
import { mergePackageJsonFromModules, writeJson } from "./stage-files.js";
import { synthesizeNextConfig } from "./synthesize-next-config.js";
import { synthesizeAppProviders } from "./synthesize-providers.js";
import { synthesizeProxy } from "./synthesize-proxy.js";
import {
  collectCompositionIssues,
  type CompositionIssue,
  type PlannedFile,
} from "./validate-composition.js";

const COPY_EXCLUDED = new Set([
  "node_modules",
  ".next",
  "out",
  "build",
  "coverage",
  ".turbo",
  ".vercel",
  ".DS_Store",
  "next-env.d.ts",
  "AGENTS.md",
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
]);

export class CompositionError extends Error {
  readonly issues: CompositionIssue[];

  constructor(message: string, issues: CompositionIssue[] = []) {
    super(message);
    this.name = "CompositionError";
    this.issues = issues;
  }
}

export type ComposeProjectInput = {
  /** Absolute destination directory (must be empty or missing). */
  targetRoot: string;
  /** Absolute path to `templates/base`. */
  baseRoot: string;
  /** Loaded module catalog. */
  catalog: LoadedModuleCatalog;
  /** Optional profile catalog when `profile` is set. */
  profiles?: LoadedProfileCatalog;
  /** Profile id to resolve (mutually exclusive with bare `modules` unless include/exclude used). */
  profile?: ProfileId;
  /** Explicit module ids when not using a profile (also used for "full" selectable set). */
  modules?: readonly string[];
  include?: readonly string[];
  exclude?: readonly string[];
  /** When true, plan and validate without writing. */
  dryRun?: boolean;
  /** Fixed createdAt for deterministic next-foundation.json. */
  createdAt?: string;
  foundationVersion?: string;
  /** npm package name written into generated `package.json`. */
  projectName?: string;
  /** Recorded in `next-foundation.json` when provided. */
  packageManager?: string;
};

export type ComposeProjectResult = {
  selected: string[];
  installOrder: string[];
  profileId: string | null;
  stagedFiles: string[];
  issues: CompositionIssue[];
  packageJson: Record<string, unknown>;
};

function conditionSatisfied(condition: string | undefined, selected: Set<string>): boolean {
  try {
    return conditionSatisfiedShared(condition, selected);
  } catch (error) {
    throw new CompositionError(error instanceof Error ? error.message : String(error));
  }
}

function copyBaseLayer(baseRoot: string, out: string, omit: readonly string[]): void {
  cpSync(baseRoot, out, {
    recursive: true,
    filter(source) {
      const name = path.basename(source);
      const relative = path.relative(baseRoot, source).split(path.sep).join("/");
      if (
        COPY_EXCLUDED.has(name) ||
        relative === ".husky/_" ||
        omit.includes(relative) ||
        (name !== ".env.example" && /^\.env(?:\.|$)/.test(name)) ||
        /\.(tsbuildinfo|log|pem)$/.test(name)
      ) {
        return false;
      }
      if (lstatSync(source).isSymbolicLink()) {
        throw new CompositionError(`Unexpected template symlink: ${source}`);
      }
      return true;
    },
  });
}

function planModuleFiles(
  catalog: LoadedModuleCatalog,
  installOrder: readonly string[],
  selected: Set<string>,
): PlannedFile[] {
  const planned: PlannedFile[] = [];
  for (const moduleId of installOrder) {
    const manifest = catalog.manifests.get(moduleId);
    if (manifest === undefined) {
      throw new CompositionError(`Module "${moduleId}" missing from catalog`);
    }
    for (const file of manifest.files) {
      if (!conditionSatisfied(file.condition, selected)) continue;
      planned.push({
        moduleId,
        target: file.target,
        overwritePolicy: file.overwritePolicy,
        condition: file.condition,
      });
    }
  }
  return planned;
}

/**
 * When `i18n` is selected, auth ships `/[locale]/login` and the unprefixed `/login` route must not
 * remain (next-intl `localePrefix: "always"`).
 */
export function reconcileAuthLoginRoutes(
  targetRoot: string,
  selected: ReadonlySet<string>,
  stagedFiles: readonly string[],
): string[] {
  if (!selected.has("i18n") || !selected.has("auth")) {
    return [...stagedFiles];
  }
  const nonLocaleLoginRoot = path.join(targetRoot, "src/app/login");
  if (existsSync(nonLocaleLoginRoot)) {
    rmSync(nonLocaleLoginRoot, { recursive: true, force: true });
  }
  return stagedFiles.filter((relative) => !relative.startsWith("src/app/login/"));
}

function stagePlannedFiles(
  catalog: LoadedModuleCatalog,
  installOrder: readonly string[],
  selected: Set<string>,
  targetRoot: string,
): string[] {
  const staged: string[] = [];
  for (const moduleId of installOrder) {
    const manifest = catalog.manifests.get(moduleId);
    const moduleDir = catalog.moduleDirs.get(moduleId);
    if (manifest === undefined || moduleDir === undefined) {
      throw new CompositionError(`Module "${moduleId}" missing from catalog`);
    }
    for (const file of manifest.files) {
      if (!conditionSatisfied(file.condition, selected)) continue;
      const absoluteSource = path.resolve(moduleDir, file.source);
      if (!existsSync(absoluteSource)) {
        throw new CompositionError(`Module "${moduleId}" missing file source: ${file.source}`);
      }
      const absoluteTarget = assertSafeProjectPath(targetRoot, file.target);
      if (existsSync(absoluteTarget)) {
        if (file.overwritePolicy === "error") {
          // Base or earlier module already owns this path.
          const sourceBuf = readFileSync(absoluteSource);
          const targetBuf = readFileSync(absoluteTarget);
          if (sourceBuf.equals(targetBuf)) {
            staged.push(file.target);
            continue;
          }
          throw new CompositionError(
            `Refusing silent overwrite of "${file.target}" from module "${moduleId}" (overwritePolicy=error)`,
          );
        }
        if (file.overwritePolicy === "skip-if-identical") {
          const sourceStat = lstatSync(absoluteSource);
          const targetStat = lstatSync(absoluteTarget);
          if (sourceStat.isFile() && targetStat.isFile()) {
            if (readFileSync(absoluteSource).equals(readFileSync(absoluteTarget))) {
              staged.push(file.target);
              continue;
            }
          }
        }
        // prompt / differing skip-if-identical: copy for greenfield composition
      }
      mkdirSync(path.dirname(absoluteTarget), { recursive: true });
      cpSync(absoluteSource, absoluteTarget, { recursive: true });
      staged.push(file.target);
    }
  }
  return staged;
}

function appendGitignore(targetRoot: string, manifests: readonly ModuleManifest[]): void {
  const entries = manifests.flatMap((manifest) =>
    manifest.configOperations
      .filter((operation) => operation.type === "gitignore-append")
      .flatMap((operation) => operation.entries),
  );
  if (entries.length === 0) return;
  const gitignorePath = path.join(targetRoot, ".gitignore");
  const existing = existsSync(gitignorePath) ? readFileSync(gitignorePath, "utf8") : "";
  const present = new Set(
    existing
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  );
  const additions = [...new Set(entries)].filter((entry) => !present.has(entry)).sort();
  if (additions.length === 0) return;
  const suffix = `${existing.endsWith("\n") || existing.length === 0 ? "" : "\n"}${additions.join("\n")}\n`;
  writeFileSync(gitignorePath, `${existing}${suffix}`, "utf8");
}

function writePnpmWorkspace(targetRoot: string, selected: ReadonlySet<string>): void {
  if (!selected.has("i18n") && !selected.has("testing")) return;
  const content = `# pnpm settings for this application (npm, Yarn, and Bun ignore this file).
#
# pnpm denies dependency build scripts unless they are reviewed. @swc/core and
# @parcel/watcher are installed by next-intl for its optional message extractor;
# both ship prebuilt platform binaries, so their install scripts are not needed.
# MSW's postinstall only offers the optional browser worker; Node tests use \`msw/node\`.
# esbuild arrives through Vitest and already ships platform binaries.
allowBuilds:
  "@parcel/watcher": false
  "@swc/core": false
  esbuild: false
  msw: false
`;
  writeFileSync(path.join(targetRoot, "pnpm-workspace.yaml"), content, "utf8");
}

function writePerformanceBudgets(targetRoot: string, selected: ReadonlySet<string>): void {
  if (!selected.has("i18n")) return;
  const budgets = {
    $comment:
      "Checked by `npm run check:performance` after `next build` (default CSP mode). Sizes are gzip KiB of the JavaScript a page loads before hydration.",
    sharedJsGzipKiB: 165,
    totalCssGzipKiB: 20,
    defaultRoute: { initialJsGzipKiB: 300 },
    routes: {
      "/_not-found": { initialJsGzipKiB: 165 },
      "/[locale]": { initialJsGzipKiB: 260 },
      "/[locale]/[...rest]": { initialJsGzipKiB: 240 },
    },
    staticRoutes: [
      "/[locale]",
      "/[locale]/opengraph-image",
      "/_not-found",
      "/icon.svg",
      ...(selected.has("seo") ? ["/robots.txt", "/sitemap.xml"] : []),
    ],
  };
  writeJson(path.join(targetRoot, "performance-budgets.json"), budgets);
}

function resolveSelection(input: ComposeProjectInput): {
  selected: string[];
  installOrder: string[];
  toInstall: ModuleManifest[];
  profileId: string | null;
} {
  if (input.profile !== undefined) {
    if (input.profiles === undefined) {
      throw new CompositionError("profiles catalog is required when composing a profile");
    }
    const resolved = resolveProfile({
      profile: input.profile,
      profiles: input.profiles.manifests,
      manifests: input.catalog.manifests,
      include: input.include,
      exclude: input.exclude,
    });
    return {
      selected: resolved.selected,
      installOrder: resolved.installOrder,
      toInstall: resolved.toInstall,
      profileId: resolved.profileId,
    };
  }

  const requested =
    input.modules ??
    [...input.catalog.manifests.keys()].filter((id) => id !== "storybook" && id !== "openapi");
  const resolved = resolveModules({
    requested: [...requested, ...(input.include ?? [])],
    manifests: input.catalog.manifests,
  });
  let selected = resolved.selected;
  let installOrder = resolved.installOrder;
  let toInstall = resolved.toInstall;
  if (input.exclude !== undefined && input.exclude.length > 0) {
    const exclude = new Set(input.exclude);
    selected = selected.filter((id) => !exclude.has(id));
    installOrder = installOrder.filter((id) => !exclude.has(id));
    toInstall = toInstall.filter((manifest) => !exclude.has(manifest.id));
  }
  return { selected, installOrder, toInstall, profileId: null };
}

function assertEmptyTarget(targetRoot: string): { existed: boolean } {
  const existing = lstatSync(targetRoot, { throwIfNoEntry: false });
  if (!existing) return { existed: false };
  if (!existing.isDirectory() || readdirSync(targetRoot).length) {
    throw new CompositionError(`Composition requires an empty output directory: ${targetRoot}`);
  }
  return { existed: true };
}

/**
 * Deterministically compose `templates/base` + selected modules into `targetRoot`.
 * Replaces the temporary full-overlay composition path for profiles, bare base, and custom sets.
 */
export function composeProject(input: ComposeProjectInput): ComposeProjectResult {
  const { selected, installOrder, toInstall, profileId } = resolveSelection(input);
  const selectedSet = new Set(selected);
  const planned = planModuleFiles(input.catalog, installOrder, selectedSet);
  const issues = collectCompositionIssues({
    manifests: toInstall,
    selected: selectedSet,
    plannedFiles: planned,
  });
  if (issues.length > 0) {
    throw new CompositionError(
      `Composition validation failed:\n${issues.map((issue) => `  - ${issue.message}`).join("\n")}`,
      issues,
    );
  }

  const basePackage = JSON.parse(
    readFileSync(path.join(input.baseRoot, "package.json"), "utf8"),
  ) as Record<string, unknown>;
  const packageJson = mergePackageJsonFromModules(basePackage, toInstall);

  if (input.dryRun) {
    return {
      selected,
      installOrder,
      profileId,
      stagedFiles: planned.map((file) => file.target),
      issues,
      packageJson,
    };
  }

  const { existed } = assertEmptyTarget(input.targetRoot);
  const parent = path.dirname(path.resolve(input.targetRoot));
  mkdirSync(parent, { recursive: true });
  // Stage beside the destination so `rename` stays on the same filesystem.
  const staging = mkdtempSync(path.join(parent, ".nf-compose-"));

  try {
    const omit = selectedSet.has("i18n") ? ["src/app/page.tsx"] : [];
    copyBaseLayer(input.baseRoot, staging, omit);
    restorePackedGitignoreNames(staging);

    const stagedFiles = stagePlannedFiles(input.catalog, installOrder, selectedSet, staging);
    restorePackedGitignoreNames(staging);
    // Locale routing owns `/[locale]/login`; drop the unprefixed auth login page when i18n is on.
    const retainedStagedFiles = reconcileAuthLoginRoutes(staging, selectedSet, stagedFiles);

    if (input.projectName !== undefined && input.projectName.length > 0) {
      packageJson.name = input.projectName;
    }

    writeJson(path.join(staging, "package.json"), packageJson);

    const env = mergeEnvFromModules(toInstall);
    writeFileSync(path.join(staging, "src/config/env.server.ts"), env.serverSource, "utf8");
    writeFileSync(path.join(staging, "src/config/env.client.ts"), env.clientSource, "utf8");
    writeFileSync(path.join(staging, ".env.example"), env.envExample, "utf8");

    writeFileSync(
      path.join(staging, "next.config.ts"),
      synthesizeNextConfig(toInstall, selectedSet),
      "utf8",
    );
    writeFileSync(
      path.join(staging, "src/proxy.ts"),
      synthesizeProxy(toInstall, selectedSet),
      "utf8",
    );
    writeFileSync(
      path.join(staging, "src/providers/app-providers.tsx"),
      synthesizeAppProviders(toInstall, selectedSet),
      "utf8",
    );

    appendGitignore(staging, toInstall);
    writePnpmWorkspace(staging, selectedSet);
    writePerformanceBudgets(staging, selectedSet);

    // Record managed synthesized + staged paths for day-2 tooling (P21).
    const managedContents: Array<{ path: string; content: Buffer }> = [];
    for (const relative of [
      "package.json",
      "next.config.ts",
      "src/proxy.ts",
      "src/providers/app-providers.tsx",
      "src/config/env.server.ts",
      "src/config/env.client.ts",
      ".env.example",
      "next-foundation.json",
    ]) {
      const absolute = path.join(staging, relative);
      if (existsSync(absolute) && lstatSync(absolute).isFile()) {
        managedContents.push({ path: relative, content: readFileSync(absolute) });
      }
    }
    for (const relative of retainedStagedFiles) {
      const absolute = assertSafeProjectPath(staging, relative);
      if (existsSync(absolute) && lstatSync(absolute).isFile()) {
        managedContents.push({ path: relative, content: readFileSync(absolute) });
      }
    }

    const foundation = buildNextFoundationJson({
      version: input.foundationVersion ?? "0.4.0",
      profile: profileId,
      modules: selected,
      packageManager: input.packageManager,
      files: managedContents.map((file) => ({
        path: file.path,
        content: file.content,
      })),
      createdAt: input.createdAt,
    });
    // Recompute hash list excluding next-foundation.json itself for stability, then write.
    writeFileSync(
      path.join(staging, "next-foundation.json"),
      stringifyNextFoundationJson({
        ...foundation,
        files: foundation.files.filter((file) => file.path !== "next-foundation.json"),
      }),
      "utf8",
    );

    // Ensure no path escapes (defense in depth after staging).
    for (const relative of retainedStagedFiles) {
      assertSafeProjectPath(staging, relative);
    }

    if (existed) rmdirSync(input.targetRoot);
    renameSync(staging, input.targetRoot);

    return {
      selected,
      installOrder,
      profileId,
      stagedFiles: [
        ...retainedStagedFiles,
        "package.json",
        "next.config.ts",
        "src/proxy.ts",
        "src/providers/app-providers.tsx",
        "src/config/env.server.ts",
        "src/config/env.client.ts",
        ".env.example",
        "next-foundation.json",
      ],
      issues,
      packageJson,
    };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
