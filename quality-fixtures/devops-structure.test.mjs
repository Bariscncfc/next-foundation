// Structural guarantees of the P15 DevOps & deployment assets.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

const repoRoot = path.resolve(import.meta.dirname, "..");
const override = process.env.NEXT_FOUNDATION_API_TEMPLATE;
const templateRoot = override ? path.resolve(override) : path.join(repoRoot, "templates", "base");
const readTemplate = (relative) => readFileSync(path.join(templateRoot, relative), "utf8");
const readRepo = (relative) => readFileSync(path.join(repoRoot, relative), "utf8");

describe("devops structure", () => {
  test("standalone output and health route ship in the base template", () => {
    assert.match(readTemplate("next.config.ts"), /output:\s*"standalone"/);
    assert.ok(existsSync(path.join(templateRoot, "src/app/api/health/route.ts")));
    const health = readTemplate("src/app/api/health/route.ts");
    assert.match(health, /status:\s*"ok"/);
    assert.doesNotMatch(health, /process\.env/);
    assert.doesNotMatch(health, /serverEnv|AUTH_SECRET|SENTRY_DSN/);
    assert.match(readTemplate("src/instrumentation.ts"), /registerGracefulShutdown/);
  });

  test("Docker assets are non-root, secret-free, and extractable from the app root", () => {
    assert.ok(existsSync(path.join(templateRoot, "Dockerfile")));
    assert.ok(existsSync(path.join(templateRoot, ".dockerignore")));
    assert.ok(existsSync(path.join(templateRoot, "docker-compose.yml")));
    const dockerfile = readTemplate("Dockerfile");
    assert.match(dockerfile, /USER nextjs/);
    assert.match(dockerfile, /STOPSIGNAL SIGTERM/);
    assert.match(dockerfile, /HEALTHCHECK/);
    assert.match(dockerfile, /standalone/);
    assert.doesNotMatch(dockerfile, /AUTH_SECRET|SENTRY_DSN|ARG\s+API_BASE_URL/);
    assert.match(readTemplate(".dockerignore"), /^\.env$/m);
    assert.match(readTemplate("docker-compose.yml"), /stop_grace_period/);
  });

  test("generated-app CI templates and Dependabot configs exist without secrets", () => {
    assert.ok(existsSync(path.join(templateRoot, ".github/workflows/ci.yml")));
    assert.ok(existsSync(path.join(templateRoot, ".gitlab-ci.yml")));
    assert.ok(existsSync(path.join(templateRoot, ".github/dependabot.yml")));
    for (const relative of [
      ".github/workflows/ci.yml",
      ".gitlab-ci.yml",
      ".github/dependabot.yml",
    ]) {
      const source = readTemplate(relative);
      assert.doesNotMatch(source, /ghp_[A-Za-z0-9]+|xox[baprs]-|AKIA[0-9A-Z]{16}/);
    }

    // Monorepo wiring stays anchored at the repository root even when templateRoot is overridden.
    assert.ok(existsSync(path.join(repoRoot, ".github/dependabot.yml")));
    const monorepoCi = readRepo(".github/workflows/ci.yml");
    assert.match(monorepoCi, /validate-docker\.mjs/);
    assert.match(monorepoCi, /name: Container image/);
    assert.match(monorepoCi, /pnpm run test:devops/);
  });

  test("focused devops tests and scripts are wired", () => {
    const rootPkg = JSON.parse(readRepo("package.json"));
    assert.equal(
      rootPkg.scripts["test:devops"],
      'node --test "quality-fixtures/devops-*.test.mjs"',
    );
    assert.equal(rootPkg.scripts["validate:docker"], "node scripts/validate-docker.mjs");
    assert.match(readRepo("docs/guides/deployment.md"), /Docker|Vercel/);
  });
});
