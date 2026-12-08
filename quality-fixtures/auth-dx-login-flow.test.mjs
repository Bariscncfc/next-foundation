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
} from "../packages/generator-core/dist/index.js";

const root = path.resolve(import.meta.dirname, "..");
const baseRoot = path.join(root, "templates/base");

function loadCatalogs() {
  const catalog = loadModuleCatalog(path.join(root, "modules"));
  assertCatalogReferences(catalog);
  const profiles = loadProfileCatalog(path.join(root, "profiles"));
  assertProfileModuleReferences(profiles, catalog.manifests);
  return { catalog, profiles };
}

function read(dir, relative) {
  return readFileSync(path.join(dir, relative), "utf8");
}

test("auth-only composition ships unprefixed /login, actions, and LoginForm without layouts/i18n", () => {
  const { catalog, profiles } = loadCatalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-auth-dx-min-"));
  try {
    const out = path.join(dir, "app");
    composeProject({
      targetRoot: out,
      baseRoot,
      catalog,
      profiles,
      modules: ["ui", "api", "auth"],
      createdAt: "1970-01-01T00:00:00.000Z",
    });

    assert.ok(existsSync(path.join(out, "src/app/login/page.tsx")));
    assert.ok(!existsSync(path.join(out, "src/app/[locale]/login/page.tsx")));
    assert.ok(existsSync(path.join(out, "src/components/shared/auth/login-form.tsx")));
    assert.ok(existsSync(path.join(out, "src/lib/auth/server/actions.ts")));

    const page = read(out, "src/app/login/page.tsx");
    assert.match(page, /auth-provider-actions/);
    assert.match(page, /LoginForm/);
    assert.doesNotMatch(page, /AuthLayout/);
    assert.doesNotMatch(page, /demo-admin-pass|ada@demo|playground-only/i);

    const form = read(out, "src/components/shared/auth/login-form.tsx");
    assert.match(form, /useAuth/);
    assert.doesNotMatch(form, /react-hook-form|@\/components\/shared\/forms/);

    const actions = read(out, "src/lib/auth/server/actions.ts");
    assert.match(actions, /loginWithCredentials/);
    assert.match(actions, /logoutSession/);
    assert.match(actions, /refreshCurrentSession/);
    assert.ok(existsSync(path.join(out, "src/lib/auth/server/auth-provider-actions.ts")));

    const proxy = read(out, "src/proxy.ts");
    assert.match(proxy, /evaluateAuthProxyRequest/);
    assert.match(proxy, /guestOnlyPrefixes:\s*\["\/login"\]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("enterprise profile localizes /login, wraps AuthLayout, and keeps adapter-backed actions", () => {
  const { catalog, profiles } = loadCatalogs();
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-auth-dx-ent-"));
  try {
    const out = path.join(dir, "app");
    composeProject({
      targetRoot: out,
      baseRoot,
      catalog,
      profiles,
      profile: "enterprise",
      createdAt: "1970-01-01T00:00:00.000Z",
    });

    assert.ok(!existsSync(path.join(out, "src/app/login/page.tsx")));
    assert.ok(existsSync(path.join(out, "src/app/[locale]/login/page.tsx")));

    const page = read(out, "src/app/[locale]/login/page.tsx");
    assert.match(page, /AuthLayout/);
    assert.match(page, /ClientMessagesProvider/);
    assert.match(page, /authProviderActions/);
    assert.match(page, /login\.title/);
    assert.doesNotMatch(page, /demo-admin-pass|ada@demo/);

    const en = JSON.parse(read(out, "messages/en/auth.json"));
    const tr = JSON.parse(read(out, "messages/tr/auth.json"));
    assert.equal(typeof en.login.title, "string");
    assert.deepEqual(Object.keys(en.login).sort(), Object.keys(tr.login).sort());

    const proxy = read(out, "src/proxy.ts");
    assert.match(proxy, /guestOnlyPrefixes:\s*\["\/login"\]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
