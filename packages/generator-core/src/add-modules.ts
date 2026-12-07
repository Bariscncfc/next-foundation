import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { conditionSatisfied } from "./condition.js";
import {
  buildNextFoundationJson,
  type NextFoundationJson,
  stringifyNextFoundationJson,
} from "./emit-foundation-json.js";
import type { LoadedModuleCatalog } from "./load-catalog.js";
import type { ModuleManifest } from "./manifest.js";
import { mergeEnvFromModules } from "./merge-env.js";
import {
  type InstallDependencies,
  installDependencies,
  type PackageManager,
  type RunPackageManagerResult,
} from "./package-manager.js";
import { restorePackedGitignoreNames } from "./packed-gitignore.js";
import { assertSafeProjectPath } from "./path-safety.js";
import { isNonSelectableModule } from "./profile.js";
import {
  assertCompatibleFoundationVersion,
  fileMatchesManagedHash,
  type LoadedProjectManifest,
  loadProjectManifest,
} from "./project-manifest.js";
import { ModuleResolutionError, resolveModules } from "./resolve.js";
import { mergePackageJsonFromModules } from "./stage-files.js";
import { synthesizeNextConfig } from "./synthesize-next-config.js";
import { synthesizeAppProviders } from "./synthesize-providers.js";
import { synthesizeProxy } from "./synthesize-proxy.js";
import {
  collectCompositionIssues,
  type CompositionIssue,
  type PlannedFile,
} from "./validate-composition.js";

const SYNTHESIZED_PATHS = [
  "package.json",
  "next.config.ts",
  "src/proxy.ts",
  "src/providers/app-providers.tsx",
  "src/config/env.server.ts",
  "src/config/env.client.ts",
  ".env.example",
] as const;

export class ModuleAddError extends Error {
  readonly code: "validation" | "conflict" | "fs-safety" | "external" | "internal";
  readonly issues: CompositionIssue[];
  readonly conflicts: FileConflict[];

  constructor(
    code: ModuleAddError["code"],
    message: string,
    options: { issues?: CompositionIssue[]; conflicts?: FileConflict[]; cause?: unknown } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "ModuleAddError";
    this.code = code;
    this.issues = options.issues ?? [];
    this.conflicts = options.conflicts ?? [];
  }
}

export type FileConflict = {
  path: string;
  reason: "user-modified" | "unmanaged-collision" | "unsafe-path";
  message: string;
};

export type PlannedChange =
  | { kind: "create"; path: string; sourceModuleId?: string }
  | { kind: "update"; path: string; sourceModuleId?: string }
  | { kind: "skip-identical"; path: string }
  | { kind: "skip-already-installed"; moduleId: string };

export type ModuleAddPlan = {
  projectRoot: string;
  installedModules: string[];
  availableModules: string[];
  requested: string[];
  modulesToAdd: string[];
  selected: string[];
  installOrder: string[];
  alreadySatisfied: string[];
  transitiveAdds: string[];
  changes: PlannedChange[];
  conflicts: FileConflict[];
  packageJson: Record<string, unknown>;
  dependencyAdds: string[];
  devDependencyAdds: string[];
  idempotent: boolean;
  issues: CompositionIssue[];
};

export type PlanModuleAddInput = {
  projectRoot: string;
  catalog: LoadedModuleCatalog;
  requested: readonly string[];
  /** CLI / generator-core package version for compatibility checks. */
  foundationVersion: string;
  /** When set, overrides load from disk (tests). */
  manifest?: LoadedProjectManifest;
};

export type ApplyModuleAddInput = PlanModuleAddInput & {
  dryRun?: boolean;
  packageManager: PackageManager;
  skipInstall?: boolean;
  /** Injected for tests. */
  install?: InstallDependencies;
  signal?: AbortSignal;
  inheritStdio?: boolean;
};

export type ApplyModuleAddResult = {
  plan: ModuleAddPlan;
  applied: boolean;
  installed: boolean;
  rolledBack: boolean;
};

type StagedWrite = {
  relativePath: string;
  content: Buffer;
  previous: Buffer | null;
  existed: boolean;
};

/**
 * List selectable modules that are not yet installed.
 */
export function listAvailableModules(
  catalog: LoadedModuleCatalog,
  installed: readonly string[],
): string[] {
  const installedSet = new Set(installed);
  return [...catalog.manifests.keys()]
    .filter((id) => !isNonSelectableModule(id) && !installedSet.has(id))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Plan an incremental module addition without writing.
 */
export function planModuleAdd(input: PlanModuleAddInput): ModuleAddPlan {
  const manifest = input.manifest ?? loadProjectManifest(input.projectRoot);
  assertCompatibleFoundationVersion(manifest.data.version, input.foundationVersion);

  const requested = normalizeRequested(input.requested, input.catalog);
  const installedModules = [...manifest.data.modules].sort(compareIds);
  const availableModules = listAvailableModules(input.catalog, installedModules);

  let resolved;
  try {
    resolved = resolveModules({
      requested,
      manifests: input.catalog.manifests,
      alreadyInstalled: installedModules,
    });
  } catch (error) {
    if (error instanceof ModuleResolutionError) {
      throw new ModuleAddError(
        error.code === "conflict" ? "conflict" : "validation",
        error.message,
      );
    }
    throw error;
  }

  const modulesToAdd = resolved.installOrder;
  const alreadySatisfied = requested.filter((id) => installedModules.includes(id));
  const transitiveAdds = modulesToAdd.filter((id) => !requested.includes(id));
  const selectedSet = new Set(resolved.selected);
  const toInstallManifests = resolved.selected
    .map((id) => input.catalog.manifests.get(id))
    .filter((entry): entry is ModuleManifest => entry !== undefined);

  const plannedModuleFiles = planAllModuleFiles(input.catalog, resolved.selected, selectedSet);
  const issues = collectCompositionIssues({
    manifests: toInstallManifests,
    selected: selectedSet,
    plannedFiles: plannedModuleFiles,
  });
  if (issues.length > 0) {
    throw new ModuleAddError(
      "validation",
      `Composition validation failed:\n${issues.map((issue) => `  - ${issue.message}`).join("\n")}`,
      { issues },
    );
  }

  const currentPackage = readJsonObject(path.join(manifest.projectRoot, "package.json"));
  const packageJson = mergePackageJsonFromModules(currentPackage, toInstallManifests);
  const { dependencyAdds, devDependencyAdds } = diffDependencies(currentPackage, packageJson);

  const synthesized = buildSynthesizedContents(toInstallManifests, selectedSet, packageJson);
  const changes: PlannedChange[] = [];
  const conflicts: FileConflict[] = [];
  const stagedContents = new Map<string, Buffer>();

  for (const id of alreadySatisfied) {
    changes.push({ kind: "skip-already-installed", moduleId: id });
  }

  for (const planned of plannedModuleFiles) {
    if (
      selectedSet.has("i18n") &&
      selectedSet.has("auth") &&
      planned.target.startsWith("src/app/login/")
    ) {
      continue;
    }
    const absoluteSource = resolveModuleSource(input.catalog, planned);
    const sourceBuf = readFileSync(absoluteSource);
    classifyFileChange({
      projectRoot: manifest.projectRoot,
      relativePath: planned.target,
      nextContent: sourceBuf,
      managedHashes: manifest.managedHashes,
      sourceModuleId: planned.moduleId,
      changes,
      conflicts,
      stagedContents,
    });
  }

  for (const relativePath of SYNTHESIZED_PATHS) {
    const nextContent = synthesized.get(relativePath);
    if (nextContent === undefined) continue;
    classifyFileChange({
      projectRoot: manifest.projectRoot,
      relativePath,
      nextContent,
      managedHashes: manifest.managedHashes,
      changes,
      conflicts,
      stagedContents,
    });
  }

  // Ancillary generated files that compose also writes.
  maybePlanAncillaryFiles({
    projectRoot: manifest.projectRoot,
    selected: selectedSet,
    manifests: toInstallManifests,
    managedHashes: manifest.managedHashes,
    changes,
    conflicts,
    stagedContents,
  });

  const mutableChanges = changes.filter(
    (change) => change.kind === "create" || change.kind === "update",
  );
  const idempotent =
    modulesToAdd.length === 0 && mutableChanges.length === 0 && conflicts.length === 0;

  return {
    projectRoot: manifest.projectRoot,
    installedModules,
    availableModules,
    requested,
    modulesToAdd,
    selected: resolved.selected,
    installOrder: modulesToAdd,
    alreadySatisfied,
    transitiveAdds,
    changes,
    conflicts,
    packageJson,
    dependencyAdds,
    devDependencyAdds,
    idempotent,
    issues,
  };
}

/**
 * Apply a module addition with snapshot rollback on failure.
 */
export async function applyModuleAdd(input: ApplyModuleAddInput): Promise<ApplyModuleAddResult> {
  const manifest = input.manifest ?? loadProjectManifest(input.projectRoot);
  const plan = planModuleAdd({ ...input, manifest });

  if (plan.conflicts.length > 0) {
    throw new ModuleAddError("fs-safety", formatConflicts(plan.conflicts), {
      conflicts: plan.conflicts,
    });
  }

  if (input.dryRun || plan.idempotent) {
    return { plan, applied: false, installed: false, rolledBack: false };
  }

  const writes = buildWrites(manifest, input.catalog, plan, input.foundationVersion);
  const snapshot = captureSnapshot(manifest.projectRoot, writes);
  let applied = false;
  let installed = false;

  try {
    for (const write of writes) {
      const absolute = assertSafeProjectPath(manifest.projectRoot, write.relativePath);
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, write.content);
    }
    restorePackedGitignoreNames(manifest.projectRoot);
    if (plan.selected.includes("i18n") && plan.selected.includes("auth")) {
      const nonLocaleLogin = path.join(manifest.projectRoot, "src/app/login");
      if (existsSync(nonLocaleLogin)) {
        rmSync(nonLocaleLogin, { recursive: true, force: true });
      }
    }
    applied = true;

    if (!input.skipInstall) {
      const install = input.install ?? installDependencies;
      const result: RunPackageManagerResult = await install({
        manager: input.packageManager,
        cwd: manifest.projectRoot,
        signal: input.signal,
        inheritStdio: input.inheritStdio ?? Boolean(process.stdout.isTTY),
      });
      if (result.code !== 0) {
        const detail = [result.stderr, result.stdout].filter(Boolean).join("\n").trim();
        throw new ModuleAddError(
          "external",
          `Dependency installation with ${input.packageManager} failed.${detail ? `\n${detail.slice(0, 2000)}` : ""}`,
        );
      }
      installed = true;
    }

    return { plan, applied, installed, rolledBack: false };
  } catch (error) {
    restoreSnapshot(manifest.projectRoot, snapshot);
    if (error instanceof ModuleAddError) {
      throw new ModuleAddError(
        error.code,
        `${error.message}\nWorking tree restored to the pre-add state.`,
        {
          issues: error.issues,
          conflicts: error.conflicts,
          cause: error,
        },
      );
    }
    throw new ModuleAddError(
      "internal",
      `Module add failed and the working tree was restored.\n${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

function normalizeRequested(requested: readonly string[], catalog: LoadedModuleCatalog): string[] {
  const unique = [...new Set(requested.map((id) => id.trim()).filter(Boolean))].sort(compareIds);
  for (const id of unique) {
    if (isNonSelectableModule(id)) {
      throw new ModuleAddError(
        "validation",
        `Module "${id}" is unfinished and cannot be selected (Storybook/OpenAPI stubs are not available yet).`,
      );
    }
    if (!catalog.manifests.has(id)) {
      throw new ModuleAddError("validation", `Unknown module "${id}".`);
    }
  }
  return unique;
}

function planAllModuleFiles(
  catalog: LoadedModuleCatalog,
  installOrder: readonly string[],
  selected: Set<string>,
): PlannedFile[] {
  const planned: PlannedFile[] = [];
  for (const moduleId of installOrder) {
    const manifest = catalog.manifests.get(moduleId);
    if (manifest === undefined) {
      throw new ModuleAddError("internal", `Module "${moduleId}" missing from catalog`);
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

function resolveModuleSource(catalog: LoadedModuleCatalog, planned: PlannedFile): string {
  const manifest = catalog.manifests.get(planned.moduleId);
  const moduleDir = catalog.moduleDirs.get(planned.moduleId);
  if (manifest === undefined || moduleDir === undefined) {
    throw new ModuleAddError("internal", `Module "${planned.moduleId}" missing from catalog`);
  }
  const entry = manifest.files.find(
    (file) =>
      file.target === planned.target &&
      file.overwritePolicy === planned.overwritePolicy &&
      file.condition === planned.condition,
  );
  if (entry === undefined) {
    throw new ModuleAddError(
      "internal",
      `Module "${planned.moduleId}" missing file entry for ${planned.target}`,
    );
  }
  const absoluteSource = path.resolve(moduleDir, entry.source);
  if (!existsSync(absoluteSource)) {
    throw new ModuleAddError(
      "internal",
      `Module "${planned.moduleId}" missing file source: ${entry.source}`,
    );
  }
  return absoluteSource;
}

function buildSynthesizedContents(
  manifests: readonly ModuleManifest[],
  selected: Set<string>,
  packageJson: Record<string, unknown>,
): Map<string, Buffer> {
  const env = mergeEnvFromModules(manifests);
  const map = new Map<string, Buffer>();
  map.set("package.json", Buffer.from(`${JSON.stringify(packageJson, null, 2)}\n`, "utf8"));
  map.set("next.config.ts", Buffer.from(synthesizeNextConfig(manifests, selected), "utf8"));
  map.set("src/proxy.ts", Buffer.from(synthesizeProxy(manifests, selected), "utf8"));
  map.set(
    "src/providers/app-providers.tsx",
    Buffer.from(synthesizeAppProviders(manifests, selected), "utf8"),
  );
  map.set("src/config/env.server.ts", Buffer.from(env.serverSource, "utf8"));
  map.set("src/config/env.client.ts", Buffer.from(env.clientSource, "utf8"));
  map.set(".env.example", Buffer.from(env.envExample, "utf8"));
  return map;
}

function classifyFileChange(input: {
  projectRoot: string;
  relativePath: string;
  nextContent: Buffer;
  managedHashes: Map<string, string>;
  sourceModuleId?: string;
  changes: PlannedChange[];
  conflicts: FileConflict[];
  stagedContents: Map<string, Buffer>;
}): void {
  let absolute: string;
  try {
    absolute = assertSafeProjectPath(input.projectRoot, input.relativePath);
  } catch (error) {
    input.conflicts.push({
      path: input.relativePath,
      reason: "unsafe-path",
      message: error instanceof Error ? error.message : String(error),
    });
    return;
  }

  const exists = existsSync(absolute);
  if (!exists) {
    input.changes.push({
      kind: "create",
      path: input.relativePath,
      sourceModuleId: input.sourceModuleId,
    });
    input.stagedContents.set(input.relativePath, input.nextContent);
    return;
  }

  if (!lstatSync(absolute).isFile()) {
    input.conflicts.push({
      path: input.relativePath,
      reason: "unmanaged-collision",
      message: `Refusing to replace non-file path "${input.relativePath}".`,
    });
    return;
  }

  const current = readFileSync(absolute);
  if (current.equals(input.nextContent)) {
    input.changes.push({ kind: "skip-identical", path: input.relativePath });
    return;
  }

  const expectedHash = input.managedHashes.get(input.relativePath);
  if (expectedHash === undefined) {
    // Allow append-only .gitignore updates without a managed hash (compose does not hash it).
    if (
      input.relativePath === ".gitignore" &&
      input.nextContent.toString("utf8").startsWith(current.toString("utf8"))
    ) {
      input.changes.push({
        kind: "update",
        path: input.relativePath,
        sourceModuleId: input.sourceModuleId,
      });
      input.stagedContents.set(input.relativePath, input.nextContent);
      return;
    }
    input.conflicts.push({
      path: input.relativePath,
      reason: "unmanaged-collision",
      message: `Refusing to overwrite existing unmanaged file "${input.relativePath}".`,
    });
    return;
  }

  if (!fileMatchesManagedHash(current, expectedHash)) {
    input.conflicts.push({
      path: input.relativePath,
      reason: "user-modified",
      message: `Refusing to overwrite user-modified file "${input.relativePath}" (SHA-256 no longer matches next-foundation.json).`,
    });
    return;
  }

  input.changes.push({
    kind: "update",
    path: input.relativePath,
    sourceModuleId: input.sourceModuleId,
  });
  input.stagedContents.set(input.relativePath, input.nextContent);
}

function maybePlanAncillaryFiles(input: {
  projectRoot: string;
  selected: ReadonlySet<string>;
  manifests: readonly ModuleManifest[];
  managedHashes: Map<string, string>;
  changes: PlannedChange[];
  conflicts: FileConflict[];
  stagedContents: Map<string, Buffer>;
}): void {
  const gitignoreAdditions = collectGitignoreAdditions(input.manifests);
  if (gitignoreAdditions.length > 0) {
    const relativePath = ".gitignore";
    const absolute = path.join(input.projectRoot, relativePath);
    const existing = existsSync(absolute) ? readFileSync(absolute, "utf8") : "";
    const present = new Set(
      existing
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    );
    const additions = gitignoreAdditions.filter((entry) => !present.has(entry));
    if (additions.length > 0) {
      const next = `${existing}${existing.endsWith("\n") || existing.length === 0 ? "" : "\n"}${additions.join("\n")}\n`;
      classifyFileChange({
        projectRoot: input.projectRoot,
        relativePath,
        nextContent: Buffer.from(next, "utf8"),
        managedHashes: input.managedHashes,
        changes: input.changes,
        conflicts: input.conflicts,
        stagedContents: input.stagedContents,
      });
    }
  }

  if (input.selected.has("i18n") || input.selected.has("testing")) {
    const content = pnpmWorkspaceContent();
    classifyFileChange({
      projectRoot: input.projectRoot,
      relativePath: "pnpm-workspace.yaml",
      nextContent: Buffer.from(content, "utf8"),
      managedHashes: input.managedHashes,
      changes: input.changes,
      conflicts: input.conflicts,
      stagedContents: input.stagedContents,
    });
  }

  if (input.selected.has("i18n")) {
    const budgets = performanceBudgets(input.selected);
    classifyFileChange({
      projectRoot: input.projectRoot,
      relativePath: "performance-budgets.json",
      nextContent: Buffer.from(`${JSON.stringify(budgets, null, 2)}\n`, "utf8"),
      managedHashes: input.managedHashes,
      changes: input.changes,
      conflicts: input.conflicts,
      stagedContents: input.stagedContents,
    });
  }
}

function buildWrites(
  manifest: LoadedProjectManifest,
  catalog: LoadedModuleCatalog,
  plan: ModuleAddPlan,
  foundationVersion: string,
): StagedWrite[] {
  // Recompute staged content map by re-running plan classification internals via planModuleAdd fields.
  const selectedSet = new Set(plan.selected);
  const toInstallManifests = plan.selected
    .map((id) => catalog.manifests.get(id))
    .filter((entry): entry is ModuleManifest => entry !== undefined);
  const packageJson = plan.packageJson;
  const synthesized = buildSynthesizedContents(toInstallManifests, selectedSet, packageJson);
  const stagedContents = new Map<string, Buffer>();

  const plannedModuleFiles = planAllModuleFiles(catalog, plan.selected, selectedSet);
  for (const planned of plannedModuleFiles) {
    if (
      selectedSet.has("i18n") &&
      selectedSet.has("auth") &&
      planned.target.startsWith("src/app/login/")
    ) {
      continue;
    }
    const absoluteSource = resolveModuleSource(catalog, planned);
    stagedContents.set(planned.target, readFileSync(absoluteSource));
  }
  for (const [relativePath, content] of synthesized) {
    stagedContents.set(relativePath, content);
  }

  // Re-apply ancillary only when the plan included create/update for them.
  const mutablePaths = new Set(
    plan.changes
      .filter((change) => change.kind === "create" || change.kind === "update")
      .map((change) => change.path),
  );

  const ancillaryScratch: PlannedChange[] = [];
  const ancillaryConflicts: FileConflict[] = [];
  const ancillaryContents = new Map<string, Buffer>();
  maybePlanAncillaryFiles({
    projectRoot: manifest.projectRoot,
    selected: selectedSet,
    manifests: toInstallManifests,
    managedHashes: manifest.managedHashes,
    changes: ancillaryScratch,
    conflicts: ancillaryConflicts,
    stagedContents: ancillaryContents,
  });
  for (const [relativePath, content] of ancillaryContents) {
    if (mutablePaths.has(relativePath)) {
      stagedContents.set(relativePath, content);
    }
  }

  const writes: StagedWrite[] = [];
  for (const relativePath of mutablePaths) {
    const content = stagedContents.get(relativePath);
    if (content === undefined) continue;
    const absolute = assertSafeProjectPath(manifest.projectRoot, relativePath);
    const existed = existsSync(absolute);
    writes.push({
      relativePath,
      content,
      previous: existed ? readFileSync(absolute) : null,
      existed,
    });
  }

  // Update next-foundation.json metadata with new module set + hashes.
  const foundationPath = "next-foundation.json";
  const absoluteFoundation = path.join(manifest.projectRoot, foundationPath);
  const previousFoundation = existsSync(absoluteFoundation)
    ? readFileSync(absoluteFoundation)
    : null;

  const contentByPath = new Map<string, Buffer>();
  // Start from current managed files on disk (post planned writes).
  for (const file of manifest.data.files) {
    if (file.path === foundationPath) continue;
    const absolute = path.join(manifest.projectRoot, file.path);
    if (existsSync(absolute) && lstatSync(absolute).isFile()) {
      contentByPath.set(file.path, readFileSync(absolute));
    }
  }
  for (const write of writes) {
    contentByPath.set(write.relativePath, write.content);
  }

  const nextFoundation: NextFoundationJson = buildNextFoundationJson({
    version: foundationVersion,
    profile: manifest.data.profile,
    modules: plan.selected,
    packageManager: manifest.data.packageManager,
    createdAt: manifest.data.createdAt,
    files: [...contentByPath.entries()].map(([filePath, content]) => ({
      path: filePath,
      content,
    })),
  });
  nextFoundation.files = nextFoundation.files.filter((file) => file.path !== foundationPath);

  writes.push({
    relativePath: foundationPath,
    content: Buffer.from(stringifyNextFoundationJson(nextFoundation), "utf8"),
    previous: previousFoundation,
    existed: previousFoundation !== null,
  });

  return writes;
}

function captureSnapshot(projectRoot: string, writes: readonly StagedWrite[]): StagedWrite[] {
  // Snapshot already embeds previous buffers from buildWrites.
  void projectRoot;
  return writes.map((write) => ({ ...write }));
}

function restoreSnapshot(projectRoot: string, snapshot: readonly StagedWrite[]): void {
  // Restore in reverse order; delete files that did not exist before.
  for (const write of [...snapshot].reverse()) {
    const absolute = assertSafeProjectPath(projectRoot, write.relativePath);
    if (!write.existed || write.previous === null) {
      rmSync(absolute, { force: true });
      continue;
    }
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, write.previous);
  }
}

function readJsonObject(filePath: string): Record<string, unknown> {
  if (!existsSync(filePath)) {
    throw new ModuleAddError("validation", `Missing package.json at ${filePath}`);
  }
  try {
    const value = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new ModuleAddError("validation", `package.json must be a JSON object (${filePath})`);
    }
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ModuleAddError) throw error;
    throw new ModuleAddError(
      "validation",
      `Could not parse package.json: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function diffDependencies(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { dependencyAdds: string[]; devDependencyAdds: string[] } {
  const beforeDeps = (before.dependencies as Record<string, string> | undefined) ?? {};
  const afterDeps = (after.dependencies as Record<string, string> | undefined) ?? {};
  const beforeDev = (before.devDependencies as Record<string, string> | undefined) ?? {};
  const afterDev = (after.devDependencies as Record<string, string> | undefined) ?? {};

  const dependencyAdds = Object.keys(afterDeps)
    .filter((name) => beforeDeps[name] !== afterDeps[name])
    .sort(compareIds);
  const devDependencyAdds = Object.keys(afterDev)
    .filter((name) => beforeDev[name] !== afterDev[name])
    .sort(compareIds);
  return { dependencyAdds, devDependencyAdds };
}

function collectGitignoreAdditions(manifests: readonly ModuleManifest[]): string[] {
  const entries = manifests.flatMap((manifest) =>
    manifest.configOperations
      .filter((operation) => operation.type === "gitignore-append")
      .flatMap((operation) => operation.entries),
  );
  return [...new Set(entries)].sort(compareIds);
}

function pnpmWorkspaceContent(): string {
  return `# pnpm settings for this application (npm, Yarn, and Bun ignore this file).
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
}

function performanceBudgets(selected: ReadonlySet<string>): Record<string, unknown> {
  return {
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
}

function formatConflicts(conflicts: readonly FileConflict[]): string {
  const lines = [
    "Refusing to modify conflicting files:",
    ...conflicts.map((conflict) => `  - ${conflict.message}`),
    "Resolve conflicts manually or restore the managed file contents before re-running add.",
  ];
  return lines.join("\n");
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
