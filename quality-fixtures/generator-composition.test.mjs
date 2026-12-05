import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  loadModuleCatalog,
  mergePackageJsonFromModules,
  resolveModules,
} from "../packages/generator-core/dist/index.js";
import { composeTemplate } from "../scripts/compose-template.mjs";

const root = path.resolve(import.meta.dirname, "..");
const json = (dir, file) => JSON.parse(readFileSync(path.join(dir, file), "utf8"));

test("bare base needs no modules; minimal profile adds ui/theme; full matches merged deps", async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "nf-composition-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bare = path.join(dir, "bare");
  const minimal = path.join(dir, "minimal");
  const full = path.join(dir, "full");
  await composeTemplate(bare, "bare");
  await composeTemplate(minimal, "minimal");
  await composeTemplate(full, "full");

  const barePackage = json(bare, "package.json");
  assert.deepEqual(Object.keys(barePackage.dependencies).sort(), [
    "next",
    "react",
    "react-dom",
    "server-only",
    "zod",
  ]);
  assert.ok(existsSync(path.join(bare, "src/app/page.tsx")));
  assert.ok(!existsSync(path.join(bare, "src/components/ui/button.tsx")));

  const minimalPackage = json(minimal, "package.json");
  assert.ok(minimalPackage.dependencies["next-themes"]);
  assert.ok(minimalPackage.dependencies["radix-ui"]);
  assert.ok(existsSync(path.join(minimal, "src/components/ui/button.tsx")));
  assert.ok(!existsSync(path.join(minimal, "src/lib/api/http-client.ts")));

  const { manifests } = loadModuleCatalog(path.join(root, "modules"));
  const { toInstall } = resolveModules({
    requested: [...manifests.keys()].filter((id) => id !== "storybook" && id !== "openapi"),
    manifests,
  });
  const expected = mergePackageJsonFromModules(barePackage, toInstall);
  const fullPackage = json(full, "package.json");
  assert.deepEqual(fullPackage.dependencies, expected.dependencies);
  assert.deepEqual(fullPackage.devDependencies, expected.devDependencies);
  for (const manifest of toInstall) {
    for (const operation of manifest.configOperations) {
      if (operation.type !== "package-json-scripts") continue;
      for (const [name, script] of Object.entries(operation.scripts)) {
        assert.equal(fullPackage.scripts[name], script, name);
      }
    }
  }
  for (const file of [
    "messages/en/common.json",
    "src/app/[locale]/page.tsx",
    "Dockerfile",
    "vitest.config.ts",
  ]) {
    assert.ok(!existsSync(path.join(bare, file)), file);
    assert.ok(!existsSync(path.join(minimal, file)), file);
    assert.ok(existsSync(path.join(full, file)), file);
  }
  assert.ok(!existsSync(path.join(full, "src/app/page.tsx")));
  assert.ok(!existsSync(path.join(full, "src/app/[locale]/showcase")));
  assert.deepEqual(
    readFileSync(path.join(full, "src/styles/globals.css")),
    readFileSync(path.join(root, "modules/ui/files/src/styles/globals.css")),
  );
  assert.ok(existsSync(path.join(full, "next-foundation.json")));
  await assert.rejects(composeTemplate(minimal, "full"), /empty output directory/);
});
