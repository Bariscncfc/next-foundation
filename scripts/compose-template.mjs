#!/usr/bin/env node
// Repository tooling only: no composer or generator imports are shipped in generated apps.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const root = path.resolve(import.meta.dirname, "..");
const base = path.join(root, "templates/base");
const modulesRoot = path.join(root, "modules");
const profilesRoot = path.join(root, "profiles");

/**
 * Compose a project via the canonical P18 engine.
 * @param {string} out Absolute or relative empty output directory.
 * @param {"minimal" | "full" | "bare" | "enterprise" | "saas" | "public-web"} [profile]
 * @param {{ modules?: string[]; include?: string[]; exclude?: string[] }} [options]
 */
export async function composeTemplate(out, profile = "full", options = {}) {
  const {
    composeProject,
    loadModuleCatalog,
    assertCatalogReferences,
    loadProfileCatalog,
    assertProfileModuleReferences,
  } = await import("../packages/generator-core/dist/index.js");

  const catalog = loadModuleCatalog(modulesRoot);
  assertCatalogReferences(catalog);
  const profiles = loadProfileCatalog(profilesRoot);
  assertProfileModuleReferences(profiles, catalog.manifests);

  const targetRoot = path.resolve(out);
  mkdirSync(path.dirname(targetRoot), { recursive: true });

  if (profile === "bare") {
    return composeProject({
      targetRoot,
      baseRoot: base,
      catalog,
      modules: [],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
  }

  if (
    profile === "minimal" ||
    profile === "enterprise" ||
    profile === "saas" ||
    profile === "public-web"
  ) {
    return composeProject({
      targetRoot,
      baseRoot: base,
      catalog,
      profiles,
      profile,
      include: options.include,
      exclude: options.exclude,
      createdAt: "1970-01-01T00:00:00.000Z",
    });
  }

  if (profile === "full") {
    return composeProject({
      targetRoot,
      baseRoot: base,
      catalog,
      profiles,
      // All selectable modules (storybook/openapi excluded inside composeProject default).
      modules: options.modules,
      include: options.include,
      exclude: options.exclude,
      createdAt: "1970-01-01T00:00:00.000Z",
    });
  }

  // Custom module list passed as profile alias "custom" via options.modules
  if (options.modules) {
    return composeProject({
      targetRoot,
      baseRoot: base,
      catalog,
      profiles,
      modules: options.modules,
      include: options.include,
      exclude: options.exclude,
      createdAt: "1970-01-01T00:00:00.000Z",
    });
  }

  throw new Error(`Unknown profile: ${profile}`);
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      minimal: { type: "boolean" },
      bare: { type: "boolean" },
      profile: { type: "string" },
      modules: { type: "string" },
      out: { type: "string" },
    },
  });
  if (!values.out) {
    throw new Error(
      "Usage: node scripts/compose-template.mjs [--minimal | --bare | --profile <id> | --modules a,b] --out <empty-directory>",
    );
  }
  const moduleList = values.modules
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  let profile = values.profile ?? "full";
  if (values.minimal) profile = "minimal";
  if (values.bare) profile = "bare";
  await composeTemplate(path.resolve(values.out), profile, {
    modules: moduleList,
  });
}
