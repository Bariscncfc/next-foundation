#!/usr/bin/env node
// Builds the templates/base production image, starts it as a non-root container, and checks
// `/api/health` plus a localized page. Intended for local verification and the monorepo CI job.
//
// Usage: node scripts/validate-docker.mjs
// Requires Docker. Does not push images or embed secrets.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(repoRoot, "templates", "base");
const image = "next-foundation-app:p15-validate";
const containerName = "nf-p15-validate";
const hostPort = "34567";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
  return {
    status: result.status ?? (result.error ? 127 : 1),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function fail(message, detail = "") {
  process.stderr.write(`${message}${detail ? `\n${detail.trimEnd()}` : ""}\n`);
  process.exit(1);
}

if (!existsSync(path.join(templateDir, "Dockerfile"))) {
  fail("templates/base/Dockerfile is missing");
}

const dockerVersion = run("docker", ["version", "--format", "{{.Server.Version}}"]);
if (dockerVersion.status !== 0) {
  fail("Docker is required for container validation", dockerVersion.output);
}

const workDir = mkdtempSync(path.join(os.tmpdir(), "nf-docker-"));
const cleanupWork = () => {
  try {
    rmSync(workDir, { recursive: true, force: true });
  } catch {
    // best-effort
  }
};
process.on("exit", cleanupWork);

cpSync(templateDir, workDir, {
  recursive: true,
  filter: (source) => {
    const base = path.basename(source);
    return base !== "node_modules" && base !== ".next";
  },
});

process.stdout.write(`Building ${image} from a copy of templates/base…\n`);
const build = run("docker", ["build", "-t", image, "."], { cwd: workDir });
if (build.status !== 0) {
  fail("docker build failed", build.output);
}

run("docker", ["rm", "-f", containerName]);
const start = run("docker", [
  "run",
  "-d",
  "--name",
  containerName,
  "-p",
  `${hostPort}:3000`,
  image,
]);
if (start.status !== 0) {
  fail("docker run failed", start.output);
}

const cleanupContainer = () => {
  run("docker", ["rm", "-f", containerName]);
};
process.on("exit", cleanupContainer);

const origin = `http://127.0.0.1:${hostPort}`;
let healthBody = "";
let healthy = false;

async function waitForHealth() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const health = run("curl", ["-fsS", `${origin}/api/health`]);
    if (health.status === 0 && /"status"\s*:\s*"ok"/.test(health.output)) {
      healthBody = health.output.trim();
      healthy = true;
      return;
    }
    await delay(2000);
  }
}

await waitForHealth();

if (!healthy) {
  const logs = run("docker", ["logs", containerName]);
  fail("container never became healthy at /api/health", logs.output);
}

const forbidden = ["AUTH_SECRET", "API_BASE_URL", "SENTRY_DSN", "password", "token", "secret"];
if (forbidden.some((needle) => healthBody.toLowerCase().includes(needle.toLowerCase()))) {
  fail("health payload appears to leak sensitive material", healthBody);
}

const page = run("curl", ["-fsS", "-o", "/dev/null", "-w", "%{http_code}", `${origin}/en`]);
if (page.status !== 0 || page.output.trim() !== "200") {
  fail("localized production route /en did not return 200", page.output);
}

const user = run("docker", ["inspect", "-f", "{{.Config.User}}", containerName]);
if (user.status !== 0 || !/nextjs|1001/.test(user.output)) {
  fail("container is not configured to run as the non-root nextjs user", user.output);
}

const size = run("docker", ["image", "inspect", "-f", "{{.Size}}", image]);
const bytes = Number.parseInt(size.output.trim(), 10);
const mib = Number.isFinite(bytes) ? (bytes / (1024 * 1024)).toFixed(1) : "unknown";

process.stdout.write(
  [
    "✔ docker image builds",
    "✔ container runs as non-root",
    `✔ GET /api/health → ${healthBody}`,
    "✔ GET /en → 200",
    `✔ image size ≈ ${mib} MiB`,
  ].join("\n") + "\n",
);

cleanupContainer();
process.exit(0);
