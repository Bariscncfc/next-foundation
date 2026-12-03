#!/usr/bin/env node
// Lab Core Web Vitals for a finished production build, measured with Lighthouse.
//
// Starts `next start` for the application, runs Lighthouse (performance category, mobile profile:
// slow 4G and 4x CPU slowdown) several times per route, and reports the median of each metric.
// These are laboratory numbers from one machine: compare runs only when they were taken on the
// same machine with the same settings, and never present them as real-user data (field data needs
// the `useReportWebVitals` reporter planned for P14).
//
// Throttling defaults to `devtools` (the network and CPU are really slowed down). Lighthouse's
// default, `simulate`, replays an unthrottled trace; against a localhost server the async scripts
// finish before the first paint there, so it counts every script as an LCP dependency and reports
// a pessimistic LCP. Pass `--throttling simulate` to get those numbers anyway.
//
// INP cannot be measured in a navigation run without scripted interactions; Total Blocking Time
// is reported as its lab proxy, as Lighthouse does.
//
// Lighthouse and Chrome are not dependencies of this repository: Lighthouse runs through
// `pnpm dlx` (network on first use) and needs a local Chrome or Chromium (`CHROME_PATH`).
//
// Usage:
//   node scripts/measure-lab-vitals.mjs [--app apps/playground] [--routes /en,/en/showcase]
//     [--runs 3] [--json out.json] [--assert]
//   --assert  exit non-zero when a median misses a target (LCP, CLS, TBT)

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LIGHTHOUSE = "lighthouse@12.8.2";
const TARGETS = { lcpMs: 2500, cls: 0.1, tbtMs: 200 };

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
};
const appDir = path.resolve(repoRoot, option("--app", "apps/playground"));
const routes = option("--routes", "/en").split(",").filter(Boolean);
const runs = Number(option("--runs", "3"));
const jsonOut = option("--json", undefined);
const throttling = option("--throttling", "devtools");
if (!["devtools", "simulate"].includes(throttling)) {
  console.error("--throttling must be devtools or simulate.");
  process.exit(1);
}
const assertTargets = args.includes("--assert");

if (!existsSync(path.join(appDir, ".next", "BUILD_ID"))) {
  console.error(`No production build in ${appDir}. Run \`next build\` there first.`);
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

function lighthouse(url, outputDir) {
  const output = path.join(outputDir, "report.json");
  const result = spawnSync(
    "pnpm",
    [
      "dlx",
      LIGHTHOUSE,
      url,
      "--only-categories=performance",
      `--throttling-method=${throttling}`,
      "--output=json",
      `--output-path=${output}`,
      "--chrome-flags=--headless=new --no-first-run --no-default-browser-check",
      "--quiet",
    ],
    { encoding: "utf8", cwd: outputDir, env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } },
  );
  if (result.status !== 0 || !existsSync(output)) {
    throw new Error(`Lighthouse failed for ${url}:\n${result.stdout}${result.stderr}`);
  }
  const report = JSON.parse(readFileSync(output, "utf8"));
  if (report.runtimeError) {
    throw new Error(`Lighthouse could not load ${url}: ${report.runtimeError.message}`);
  }
  const audit = (id) => report.audits[id]?.numericValue ?? Number.NaN;
  return {
    score: Math.round((report.categories.performance.score ?? 0) * 100),
    lcpMs: audit("largest-contentful-paint"),
    cls: audit("cumulative-layout-shift"),
    tbtMs: audit("total-blocking-time"),
    fcpMs: audit("first-contentful-paint"),
    speedIndexMs: audit("speed-index"),
  };
}

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  [
    path.join(appDir, "node_modules/next/dist/bin/next"),
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  {
    cwd: appDir,
    env: { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let serverOutput = "";
server.stdout.on("data", (chunk) => (serverOutput += chunk));
server.stderr.on("data", (chunk) => (serverOutput += chunk));
const workDir = mkdtempSync(path.join(os.tmpdir(), "next-foundation-vitals-"));

const results = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 60 && !ready; attempt += 1) {
    try {
      await fetch(`${origin}/`, { redirect: "manual" });
      ready = true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  if (!ready) throw new Error("next start did not answer within 30 seconds.");

  for (const route of routes) {
    // One untimed request so the first measurement does not include server warm-up.
    // Retried once: the pooled keep-alive socket may have been closed by the server meanwhile.
    const warmUp = await fetch(`${origin}${route}`, { redirect: "manual" }).catch(() =>
      fetch(`${origin}${route}`, { redirect: "manual" }),
    );
    if (warmUp.status !== 200) {
      throw new Error(`${route} answered ${warmUp.status}; measure routes that render directly.`);
    }
    const samples = [];
    for (let run = 0; run < runs; run += 1) samples.push(lighthouse(`${origin}${route}`, workDir));
    const summary = Object.fromEntries(
      Object.keys(samples[0]).map((key) => [key, median(samples.map((sample) => sample[key]))]),
    );
    results.push({ route, runs, ...summary });
  }
} catch (error) {
  console.error(serverOutput.slice(-2000));
  throw error;
} finally {
  server.kill("SIGTERM");
  rmSync(workDir, { recursive: true, force: true });
}

const misses = [];
console.log(
  `Lab vitals (Lighthouse ${LIGHTHOUSE.split("@")[1]}, mobile profile, ${throttling} throttling, median of ${runs})`,
);
console.log("route".padEnd(40), "score   LCP ms   CLS     TBT ms   FCP ms   SI ms");
for (const r of results) {
  console.log(
    r.route.padEnd(40),
    String(r.score).padStart(5),
    String(Math.round(r.lcpMs)).padStart(8),
    r.cls.toFixed(3).padStart(7),
    String(Math.round(r.tbtMs)).padStart(8),
    String(Math.round(r.fcpMs)).padStart(8),
    String(Math.round(r.speedIndexMs)).padStart(7),
  );
  if (r.lcpMs > TARGETS.lcpMs) misses.push(`${r.route}: LCP ${Math.round(r.lcpMs)} ms`);
  if (r.cls > TARGETS.cls) misses.push(`${r.route}: CLS ${r.cls.toFixed(3)}`);
  if (r.tbtMs > TARGETS.tbtMs) misses.push(`${r.route}: TBT ${Math.round(r.tbtMs)} ms`);
}
if (jsonOut) writeFileSync(path.resolve(jsonOut), `${JSON.stringify(results, null, 2)}\n`);
if (misses.length > 0) {
  console.log(
    `\nTargets missed (LCP ≤ 2500 ms, CLS ≤ 0.1, TBT ≤ 200 ms):\n  ${misses.join("\n  ")}`,
  );
  if (assertTargets) process.exitCode = 1;
}
