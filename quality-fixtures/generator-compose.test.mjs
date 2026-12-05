import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  assertCatalogReferences,
  assertProfileModuleReferences,
  composeProject,
  loadModuleCatalog,
  loadProfileCatalog,
  mergePackageJsonFromModules,
  resolveModules,
} from "../packages/generator-core/dist/index.js";

const root = path.resolve(import.meta.dirname, "..");
const baseRoot = path.join(root, "templates/base");
const json = (dir, file) => JSON.parse(readFileSync(path.join(dir, file), "utf8"));

function loadCatalogs() {
  const catalog = loadModuleCatalog(path.join(root, "modules"));
  assertCatalogReferences(catalog);
  const profiles = loadProfileCatalog(path.join(root, "profiles"));
  assertProfileModuleReferences(profiles, catalog.manifests);
  return { catalog, profiles };
}

test("bare base composition has no modules and keeps the home page", () => {
  const { catalog, profiles } = loadCatalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-compose-bare-"));
  try {
    const out = path.join(dir, "app");
    const result = composeProject({
      targetRoot: out,
      baseRoot,
      catalog,
      profiles,
      modules: [],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.deepEqual(result.selected, []);
    assert.ok(existsSync(path.join(out, "src/app/page.tsx")));
    assert.ok(!existsSync(path.join(out, "src/app/[locale]/page.tsx")));
    assert.equal(json(out, "next-foundation.json").profile, null);
    assert.deepEqual(json(out, "next-foundation.json").modules, []);
    assert.deepEqual(Object.keys(json(out, "package.json").dependencies).sort(), [
      "next",
      "react",
      "react-dom",
      "server-only",
      "zod",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("all four profiles compose deterministically with next-foundation.json", () => {
  const { catalog, profiles } = loadCatalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-compose-profiles-"));
  try {
    for (const profile of ["minimal", "enterprise", "saas", "public-web"]) {
      const a = path.join(dir, `${profile}-a`);
      const b = path.join(dir, `${profile}-b`);
      composeProject({
        targetRoot: a,
        baseRoot,
        catalog,
        profiles,
        profile,
        createdAt: "1970-01-01T00:00:00.000Z",
      });
      composeProject({
        targetRoot: b,
        baseRoot,
        catalog,
        profiles,
        profile,
        createdAt: "1970-01-01T00:00:00.000Z",
      });
      assert.equal(json(a, "next-foundation.json").profile, profile);
      assert.deepEqual(json(a, "package.json").dependencies, json(b, "package.json").dependencies);
      assert.equal(
        readFileSync(path.join(a, "src/providers/app-providers.tsx"), "utf8"),
        readFileSync(path.join(b, "src/providers/app-providers.tsx"), "utf8"),
      );
      assert.equal(
        readFileSync(path.join(a, "src/proxy.ts"), "utf8"),
        readFileSync(path.join(b, "src/proxy.ts"), "utf8"),
      );
    }
    assert.ok(existsSync(path.join(dir, "minimal-a/src/components/ui/button.tsx")));
    assert.ok(!existsSync(path.join(dir, "minimal-a/src/lib/api/http-client.ts")));
    assert.ok(existsSync(path.join(dir, "public-web-a/src/app/[locale]/page.tsx")));
    assert.ok(existsSync(path.join(dir, "public-web-a/src/app/sitemap.ts")));
    assert.ok(existsSync(path.join(dir, "enterprise-a/Dockerfile")));
    assert.ok(existsSync(path.join(dir, "saas-a/src/lib/auth/server/session.ts")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("full selectable modules match merged package.json and omit stubs/showcases", () => {
  const { catalog, profiles } = loadCatalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-compose-full-"));
  try {
    const out = path.join(dir, "full");
    composeProject({
      targetRoot: out,
      baseRoot,
      catalog,
      profiles,
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    const basePackage = json(baseRoot, "package.json");
    const { toInstall } = resolveModules({
      requested: [...catalog.manifests.keys()].filter(
        (id) => id !== "storybook" && id !== "openapi",
      ),
      manifests: catalog.manifests,
    });
    const expected = mergePackageJsonFromModules(basePackage, toInstall);
    const fullPackage = json(out, "package.json");
    assert.deepEqual(fullPackage.dependencies, expected.dependencies);
    assert.deepEqual(fullPackage.devDependencies, expected.devDependencies);
    assert.ok(existsSync(path.join(out, "src/app/[locale]/page.tsx")));
    assert.ok(!existsSync(path.join(out, "src/app/page.tsx")));
    assert.ok(!existsSync(path.join(out, "src/app/[locale]/showcase")));
    assert.ok(existsSync(path.join(out, "next-foundation.json")));
    assert.match(
      readFileSync(path.join(out, "src/providers/app-providers.tsx"), "utf8"),
      /ThemeProvider/,
    );
    assert.match(readFileSync(path.join(out, "src/proxy.ts"), "utf8"), /createLocaleProxy/);
    assert.match(readFileSync(path.join(out, "next.config.ts"), "utf8"), /next-intl/);
    const home = readFileSync(path.join(out, "src/app/[locale]/page.tsx"), "utf8");
    assert.match(home, /ThemeSwitcher/);
    assert.match(home, /LanguageSwitcher/);
    assert.match(home, /buildOrganizationJsonLd/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("representative partial combinations stage only selected bridges", () => {
  const { catalog, profiles } = loadCatalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-compose-partial-"));
  try {
    const formsOnly = path.join(dir, "forms");
    composeProject({
      targetRoot: formsOnly,
      baseRoot,
      catalog,
      profiles,
      modules: ["ui", "forms"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.ok(existsSync(path.join(formsOnly, "src/lib/forms/field-errors.ts")));
    assert.ok(!existsSync(path.join(formsOnly, "src/lib/forms/field-errors.api.ts")));
    assert.ok(!existsSync(path.join(formsOnly, "src/lib/api/errors.ts")));

    const seoOnly = path.join(dir, "seo");
    composeProject({
      targetRoot: seoOnly,
      baseRoot,
      catalog,
      profiles,
      modules: ["seo"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.ok(existsSync(path.join(seoOnly, "src/app/sitemap.ts")));
    assert.ok(!existsSync(path.join(seoOnly, "src/i18n/seo.server.ts")));
    assert.match(readFileSync(path.join(seoOnly, "src/app/sitemap.ts"), "utf8"), /buildSitemap/);

    const monitoringDocker = path.join(dir, "mon");
    composeProject({
      targetRoot: monitoringDocker,
      baseRoot,
      catalog,
      profiles,
      modules: ["api", "monitoring", "docker"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    assert.match(
      readFileSync(path.join(monitoringDocker, "src/instrumentation.shutdown.ts"), "utf8"),
      /registerGracefulShutdown/,
    );

    const i18nTheme = path.join(dir, "i18n-theme");
    composeProject({
      targetRoot: i18nTheme,
      baseRoot,
      catalog,
      profiles,
      modules: ["i18n", "ui", "theme"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    const themeHome = readFileSync(path.join(i18nTheme, "src/app/[locale]/page.tsx"), "utf8");
    assert.match(themeHome, /ThemeSwitcher/);
    assert.match(themeHome, /LanguageSwitcher/);
    assert.doesNotMatch(themeHome, /buildOrganizationJsonLd/);

    const i18nSeo = path.join(dir, "i18n-seo");
    composeProject({
      targetRoot: i18nSeo,
      baseRoot,
      catalog,
      profiles,
      modules: ["i18n", "seo"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });
    const seoHome = readFileSync(path.join(i18nSeo, "src/app/[locale]/page.tsx"), "utf8");
    assert.match(seoHome, /buildOrganizationJsonLd/);
    assert.doesNotMatch(seoHome, /ThemeSwitcher/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
