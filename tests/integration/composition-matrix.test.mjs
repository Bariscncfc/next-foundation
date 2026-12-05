/**
 * P18 composition matrix — profiles, bare base, full modules, and representative partials.
 * Heavy install/build gates live in validate:standalone; this suite asserts deterministic trees.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  assertCatalogReferences,
  assertProfileModuleReferences,
  composeProject,
  loadModuleCatalog,
  loadProfileCatalog,
  PROFILE_IDS,
} from "../../packages/generator-core/dist/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const baseRoot = path.join(root, "templates/base");

function catalogs() {
  const catalog = loadModuleCatalog(path.join(root, "modules"));
  assertCatalogReferences(catalog);
  const profiles = loadProfileCatalog(path.join(root, "profiles"));
  assertProfileModuleReferences(profiles, catalog.manifests);
  return { catalog, profiles };
}

test("composition matrix: bare, four profiles, full, and partials", () => {
  const { catalog, profiles } = catalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-matrix-"));
  try {
    const bare = path.join(dir, "bare");
    composeProject({
      targetRoot: bare,
      baseRoot,
      catalog,
      profiles,
      modules: [],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.ok(existsSync(path.join(bare, "src/app/page.tsx")));
    assert.equal(
      JSON.parse(readFileSync(path.join(bare, "next-foundation.json"), "utf8")).modules.length,
      0,
    );

    for (const profile of PROFILE_IDS) {
      const out = path.join(dir, profile);
      const result = composeProject({
        targetRoot: out,
        baseRoot,
        catalog,
        profiles,
        profile,
        createdAt: "1970-01-01T00:00:00.000Z",
      });
      assert.equal(result.profileId, profile);
      assert.ok(existsSync(path.join(out, "next-foundation.json")));
      assert.ok(!existsSync(path.join(out, "src/app/[locale]/showcase")));
    }

    const full = path.join(dir, "full");
    composeProject({
      targetRoot: full,
      baseRoot,
      catalog,
      profiles,
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.ok(existsSync(path.join(full, "src/app/[locale]/page.tsx")));
    assert.ok(existsSync(path.join(full, "Dockerfile")));
    assert.ok(existsSync(path.join(full, "vitest.config.ts")));
    assert.match(
      readFileSync(path.join(full, "src/providers/app-providers.tsx"), "utf8"),
      /QueryProvider/,
    );

    const partial = path.join(dir, "i18n-seo");
    composeProject({
      targetRoot: partial,
      baseRoot,
      catalog,
      profiles,
      modules: ["ui", "theme", "layouts", "i18n", "seo"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.ok(existsSync(path.join(partial, "src/i18n/seo.server.ts")));
    assert.match(
      readFileSync(path.join(partial, "src/app/sitemap.ts"), "utf8"),
      /buildLocalizedSitemap/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
