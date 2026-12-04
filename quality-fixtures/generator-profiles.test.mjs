import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

import {
  assertCatalogReferences,
  assertProfileModuleReferences,
  loadModuleCatalog,
  loadProfileCatalog,
  NON_SELECTABLE_MODULES,
  parseModuleManifest,
  parseProfileManifest,
  PROFILE_IDS,
  ProfileResolutionError,
  resolveProfile,
  safeParseProfileManifest,
} from "../packages/generator-core/dist/index.js";

const root = path.resolve(import.meta.dirname, "..");

/** Expected included modules per docs/architecture/project-profiles.md matrix. */
const EXPECTED_INCLUDED = {
  minimal: ["theme", "ui"],
  enterprise: [
    "api",
    "auth",
    "data-table",
    "docker",
    "forms",
    "i18n",
    "layouts",
    "query",
    "rbac",
    "testing",
    "theme",
    "ui",
  ],
  saas: [
    "api",
    "auth",
    "forms",
    "i18n",
    "layouts",
    "query",
    "rbac",
    "seo",
    "testing",
    "theme",
    "ui",
  ],
  "public-web": ["i18n", "layouts", "seo", "theme", "ui"],
};

function stub(id, { requires = [], conflicts = [] } = {}) {
  return parseModuleManifest({
    id,
    version: "0.4.0",
    name: id,
    description: `${id} stub`,
    requires,
    conflicts,
    dependencies: {},
    devDependencies: {},
    compatibility: {
      foundationVersion: "^0.4.0",
      nextjs: "^16.0.0",
      node: ">=24.11.0",
    },
    files: [],
    configOperations: [],
    envVars: [],
    integrations: [],
    validation: {
      requiredFiles: [],
      requiredPackages: [],
      typecheck: false,
    },
  });
}

test("every shipped profile validates and references selectable catalog modules", () => {
  const modules = loadModuleCatalog(path.join(root, "modules"));
  const profiles = loadProfileCatalog(path.join(root, "profiles"));
  assertCatalogReferences(modules);
  assertProfileModuleReferences(profiles, modules.manifests);
  assert.deepEqual([...profiles.manifests.keys()].sort(), [...PROFILE_IDS].sort());

  for (const id of PROFILE_IDS) {
    const profile = profiles.manifests.get(id);
    assert.ok(profile);
    assert.equal(profile.id, id);
    assert.deepEqual([...profile.modules].sort(), EXPECTED_INCLUDED[id]);
    const parsed = safeParseProfileManifest(profile);
    assert.equal(parsed.success, true, id);
    for (const moduleId of [...profile.modules, ...profile.recommended]) {
      assert.ok(!NON_SELECTABLE_MODULES.includes(moduleId), `${id} selects ${moduleId}`);
      assert.ok(modules.manifests.has(moduleId), `${id} -> ${moduleId}`);
    }
  }
});

test("profile resolution matches the compatibility matrix and is deterministic", () => {
  const { manifests } = loadModuleCatalog(path.join(root, "modules"));
  const profiles = loadProfileCatalog(path.join(root, "profiles"));

  for (const id of PROFILE_IDS) {
    const forward = resolveProfile({
      profile: id,
      profiles: profiles.manifests,
      manifests,
      include: ["zustand", "monitoring"],
    });
    const reverse = resolveProfile({
      profile: id,
      profiles: profiles.manifests,
      manifests,
      include: ["monitoring", "zustand"],
    });
    assert.deepEqual(forward.installOrder, reverse.installOrder, id);
    assert.deepEqual(forward.selected, reverse.selected, id);
    for (const moduleId of EXPECTED_INCLUDED[id]) {
      assert.ok(forward.selected.includes(moduleId), `${id} missing ${moduleId}`);
    }
    assert.ok(forward.selected.includes("zustand"), id);
    assert.ok(forward.selected.includes("monitoring"), id);
    // monitoring requires api — pulled even when not in the profile defaults
    assert.ok(forward.selected.includes("api"), id);
  }

  const minimal = resolveProfile({
    profile: "minimal",
    profiles: profiles.manifests,
    manifests,
  });
  assert.deepEqual(minimal.selected, ["ui", "theme"]);
  assert.deepEqual(minimal.installOrder, ["ui", "theme"]);
});

test("include overrides expand transitive requires through resolveModules", () => {
  const { manifests } = loadModuleCatalog(path.join(root, "modules"));
  const profiles = loadProfileCatalog(path.join(root, "profiles"));
  const resolved = resolveProfile({
    profile: "minimal",
    profiles: profiles.manifests,
    manifests,
    include: ["rbac"],
  });
  assert.deepEqual(resolved.requested, ["rbac", "theme", "ui"]);
  assert.ok(resolved.selected.includes("auth"));
  assert.ok(resolved.selected.includes("api"));
  assert.ok(resolved.selected.includes("rbac"));
  assert.ok(resolved.installOrder.indexOf("api") < resolved.installOrder.indexOf("auth"));
  assert.ok(resolved.installOrder.indexOf("auth") < resolved.installOrder.indexOf("rbac"));
  assert.ok(resolved.installOrder.indexOf("ui") < resolved.installOrder.indexOf("auth"));
});

test("exclude overrides remove modules unless they are required dependencies", () => {
  const { manifests } = loadModuleCatalog(path.join(root, "modules"));
  const profiles = loadProfileCatalog(path.join(root, "profiles"));

  const withoutDocker = resolveProfile({
    profile: "enterprise",
    profiles: profiles.manifests,
    manifests,
    exclude: ["docker"],
  });
  assert.ok(!withoutDocker.selected.includes("docker"));
  assert.ok(withoutDocker.selected.includes("auth"));

  assert.throws(
    () =>
      resolveProfile({
        profile: "enterprise",
        profiles: profiles.manifests,
        manifests,
        exclude: ["auth"],
      }),
    (error) =>
      error instanceof ProfileResolutionError &&
      error.code === "excluded-required" &&
      /"auth"/.test(error.message),
  );

  assert.throws(
    () =>
      resolveProfile({
        profile: "minimal",
        profiles: profiles.manifests,
        manifests,
        include: ["theme"],
        exclude: ["ui"],
      }),
    (error) => error instanceof ProfileResolutionError && error.code === "excluded-required",
  );
});

test("unknown modules, non-selectable stubs, and conflicts produce clear errors", () => {
  const { manifests } = loadModuleCatalog(path.join(root, "modules"));
  const profiles = loadProfileCatalog(path.join(root, "profiles"));

  assert.throws(
    () =>
      resolveProfile({
        profile: "minimal",
        profiles: profiles.manifests,
        manifests,
        include: ["does-not-exist"],
      }),
    (error) => error instanceof ProfileResolutionError && error.code === "unknown-module",
  );

  assert.throws(
    () =>
      resolveProfile({
        profile: "ghost",
        profiles: profiles.manifests,
        manifests,
      }),
    (error) => error instanceof ProfileResolutionError && error.code === "unknown-profile",
  );

  for (const stubId of NON_SELECTABLE_MODULES) {
    assert.throws(
      () =>
        resolveProfile({
          profile: "minimal",
          profiles: profiles.manifests,
          manifests,
          include: [stubId],
        }),
      (error) =>
        error instanceof ProfileResolutionError &&
        error.code === "non-selectable-module" &&
        error.message.includes(stubId),
    );
  }

  const conflicting = new Map([
    ["ui", stub("ui")],
    ["theme", stub("theme", { requires: ["ui"] })],
    ["left", stub("left", { conflicts: ["right"] })],
    ["right", stub("right")],
  ]);
  const profile = parseProfileManifest({
    id: "minimal",
    version: "0.4.0",
    name: "Minimal",
    description: "test",
    modules: ["ui", "theme"],
    recommended: [],
    metadata: {
      targetUseCase: "test",
      layoutDefault: "none",
      indexingDefault: "noindex",
    },
  });
  assert.throws(
    () =>
      resolveProfile({
        profile,
        manifests: conflicting,
        include: ["left", "right"],
      }),
    (error) => error instanceof ProfileResolutionError && error.code === "conflict",
  );
});

test("profile schema rejects unfinished modules and duplicate entries", () => {
  const invalidStub = safeParseProfileManifest({
    id: "minimal",
    version: "0.4.0",
    name: "Minimal",
    description: "test",
    modules: ["ui", "storybook"],
    recommended: [],
    metadata: {
      targetUseCase: "test",
      layoutDefault: "none",
      indexingDefault: "noindex",
    },
  });
  assert.equal(invalidStub.success, false);

  const invalidDup = safeParseProfileManifest({
    id: "saas",
    version: "0.4.0",
    name: "SaaS",
    description: "test",
    modules: ["ui", "ui"],
    recommended: ["ui"],
    metadata: {
      targetUseCase: "test",
      layoutDefault: "mixed",
      indexingDefault: "index",
    },
  });
  assert.equal(invalidDup.success, false);
});
