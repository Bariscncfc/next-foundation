// Fixtures for scripts/check-workspace-deps.mjs: the real workspace passes, and each class of
// invalid package.json dependency is detected.
import assert from "node:assert/strict";
import path from "node:path";
import { describe, test } from "node:test";

import { findViolations, readWorkspace } from "../scripts/check-workspace-deps.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");

const pkg = (name, dependencies = {}, devDependencies = {}) => ({
  name,
  dependencies,
  devDependencies,
});

const validPackages = () => [
  pkg(
    "create-next-foundation",
    {},
    {
      "@next-foundation/config": "workspace:*",
      "@next-foundation/generator-core": "workspace:*",
    },
  ),
  pkg("next-foundation-cli", { "@next-foundation/generator-core": "workspace:*" }),
  pkg("@next-foundation/generator-core", {}, { "@next-foundation/config": "workspace:*" }),
  pkg("@next-foundation/config"),
];

describe("workspace dependency direction", () => {
  test("passes: the real workspace and template", () => {
    assert.deepEqual(findViolations(readWorkspace(repoRoot)), []);
  });

  test("passes: CLI packages depend on generator-core", () => {
    assert.deepEqual(findViolations({ packages: validPackages() }), []);
  });

  test("fails: generator-core depends on a CLI package", () => {
    const packages = validPackages();
    packages[2] = pkg("@next-foundation/generator-core", { "next-foundation-cli": "workspace:*" });
    const violations = findViolations({ packages });
    assert.ok(
      violations.some((v) => v.includes("generator-core: dependencies -> next-foundation-cli")),
    );
    assert.ok(violations.some((v) => v.startsWith("Circular workspace dependency")));
  });

  test("fails: shared config depends on an implementation package", () => {
    const packages = validPackages();
    packages[3] = pkg(
      "@next-foundation/config",
      {},
      { "@next-foundation/generator-core": "workspace:*" },
    );
    const violations = findViolations({ packages });
    assert.ok(
      violations.some((v) =>
        v.includes("@next-foundation/config: devDependencies -> @next-foundation/generator-core"),
      ),
    );
  });

  test("fails: one CLI depends on the other CLI", () => {
    const packages = validPackages();
    packages[1] = pkg("next-foundation-cli", { "create-next-foundation": "workspace:*" });
    const violations = findViolations({ packages });
    assert.ok(
      violations.some((v) =>
        v.includes("next-foundation-cli: dependencies -> create-next-foundation"),
      ),
    );
  });

  test("fails: shared config shipped as a runtime dependency", () => {
    const packages = validPackages();
    packages[1] = pkg("next-foundation-cli", { "@next-foundation/config": "workspace:*" });
    const violations = findViolations({ packages });
    assert.ok(violations.some((v) => v.includes("belongs in devDependencies")));
  });

  test("fails: workspace package referenced without the workspace: protocol", () => {
    const packages = validPackages();
    packages[1] = pkg("next-foundation-cli", { "@next-foundation/generator-core": "^1.0.0" });
    const violations = findViolations({ packages });
    assert.ok(violations.some((v) => v.includes("must use the workspace: protocol")));
  });

  test("fails: an unknown workspace package has no policy", () => {
    const violations = findViolations({ packages: [...validPackages(), pkg("new-package")] });
    assert.ok(violations.some((v) => v.startsWith("new-package: no dependency policy")));
  });

  test("fails: the template depends on a workspace package", () => {
    const template = pkg("app", {
      "@next-foundation/config": "workspace:*",
      "next-foundation-cli": "^1.0.0",
    });
    const violations = findViolations({ packages: validPackages(), template });
    assert.equal(violations.filter((v) => v.startsWith("templates/base:")).length >= 3, true);
  });

  test("fails: the template uses a local path specifier", () => {
    const template = pkg("app", { shared: "file:../shared" });
    const violations = findViolations({ packages: validPackages(), template });
    assert.ok(violations.some((v) => v.includes('uses "file:../shared"')));
  });
});
