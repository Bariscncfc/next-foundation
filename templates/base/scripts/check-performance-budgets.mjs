// Checks a finished production build (`.next/`) against performance-budgets.json:
//
//   - initial client JavaScript per App Router page, compressed with gzip: the framework runtime
//     plus every chunk the page's layouts, error/not-found boundaries, and page load before
//     hydration. Lazy chunks (`next/dynamic`, `import()`) are excluded because they load later;
//   - total CSS, compressed with gzip;
//   - routes that must stay statically prerendered (no accidental dynamic rendering).
//
// It reads only build output and has no dependencies, so it works offline and in CI. The numbers
// are lab measurements of bytes on the wire, not Core Web Vitals.
//
// Usage: node scripts/check-performance-budgets.mjs [--report] [--json] [--budgets <file>] [--dir <app>]
//   --report   print the table and never fail (for recording a baseline)
//   --json     print the measurements as JSON instead of the table
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const reportOnly = args.includes("--report");
const asJson = args.includes("--json");
const appDir = path.resolve(option("--dir") ?? process.cwd());
const budgetsPath = path.resolve(appDir, option("--budgets") ?? "performance-budgets.json");
const buildDir = path.join(appDir, ".next");

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(path.join(buildDir, "BUILD_ID"))) {
  fail(`No production build in ${buildDir}. Run \`next build\` first.`);
}
if (!existsSync(budgetsPath)) fail(`Budget file not found: ${budgetsPath}`);

const budgets = JSON.parse(readFileSync(budgetsPath, "utf8"));
const readJson = (file) => JSON.parse(readFileSync(path.join(buildDir, file), "utf8"));
const buildManifest = readJson("build-manifest.json");
const prerenderManifest = readJson("prerender-manifest.json");
// Served with `nomodule`: modern browsers never download it.
const polyfills = new Set(buildManifest.polyfillFiles ?? []);

const gzipSizes = new Map();
function gzipSize(file) {
  let size = gzipSizes.get(file);
  if (size === undefined) {
    size = gzipSync(readFileSync(path.join(buildDir, file)), { level: 9 }).length;
    gzipSizes.set(file, size);
  }
  return size;
}
const sum = (files) => [...files].reduce((total, file) => total + gzipSize(file), 0);
const kib = (bytes) => Math.round((bytes / 1024) * 10) / 10;

function walk(dir, visit) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else visit(full);
  }
}

// Written by `next build`: the chunks each App Router page loads before hydration (the same
// `<script>` tags the HTML references), with paths relative to the application directory.
const statsFile = path.join(buildDir, "diagnostics/route-bundle-stats.json");
if (!existsSync(statsFile)) fail(`${statsFile} is missing. Rebuild with \`next build\`.`);
const pages = JSON.parse(readFileSync(statsFile, "utf8"))
  .map(({ route, firstLoadChunkPaths }) => ({
    route,
    files: new Set(
      firstLoadChunkPaths
        .map((file) => path.relative(buildDir, path.resolve(appDir, file)))
        .filter((file) => !polyfills.has(file)),
    ),
  }))
  .sort((a, b) => a.route.localeCompare(b.route));

// The chunks every page loads: the runtime plus what the root layouts need.
const shared =
  pages.length === 0
    ? new Set()
    : pages.map(({ files }) => files).reduce((a, b) => new Set([...a].filter((f) => b.has(f))));

const cssFiles = [];
walk(path.join(buildDir, "static"), (file) => {
  if (file.endsWith(".css")) cssFiles.push(path.relative(buildDir, file));
});

const prerendered = Object.entries(prerenderManifest.routes ?? {});
const staticResults = (budgets.staticRoutes ?? []).map((route) => {
  const match = prerendered.find(
    ([pathname, info]) => pathname === route || info.srcRoute === route,
  );
  return { route, static: match !== undefined };
});

const measurements = {
  sharedJsGzipKiB: kib(sum(shared)),
  totalCssGzipKiB: kib(sum(cssFiles)),
  routes: pages.map(({ route, files }) => ({
    route,
    initialJsGzipKiB: kib(sum(files)),
    chunks: files.size,
  })),
  staticRoutes: staticResults,
};

const problems = [];
const over = (label, value, limit) => {
  if (typeof limit === "number" && value > limit) {
    problems.push(`${label}: ${value} KiB exceeds the budget of ${limit} KiB`);
  }
};
over("shared JS", measurements.sharedJsGzipKiB, budgets.sharedJsGzipKiB);
over("total CSS", measurements.totalCssGzipKiB, budgets.totalCssGzipKiB);
for (const { route, initialJsGzipKiB } of measurements.routes) {
  const limit = budgets.routes?.[route]?.initialJsGzipKiB ?? budgets.defaultRoute?.initialJsGzipKiB;
  over(`${route} initial JS`, initialJsGzipKiB, limit);
}
for (const route of Object.keys(budgets.routes ?? {})) {
  if (!pages.some((page) => page.route === route)) {
    problems.push(`${route} has a budget but is not a page of this build`);
  }
}
for (const { route, static: isStatic } of staticResults) {
  if (!isStatic) problems.push(`${route} is no longer statically prerendered`);
}

if (asJson) {
  console.log(JSON.stringify(measurements, null, 2));
} else {
  console.log(`Performance budgets (${path.relative(process.cwd(), budgetsPath) || budgetsPath})`);
  console.log(`  shared JS (gzip): ${measurements.sharedJsGzipKiB} KiB`);
  console.log(`  total CSS (gzip): ${measurements.totalCssGzipKiB} KiB`);
  for (const { route, initialJsGzipKiB, chunks } of measurements.routes) {
    console.log(
      `  ${route.padEnd(52)} ${String(initialJsGzipKiB).padStart(7)} KiB  ${chunks} chunks`,
    );
  }
  for (const { route, static: isStatic } of staticResults) {
    console.log(`  ${isStatic ? "static " : "DYNAMIC"} ${route}`);
  }
}

if (problems.length > 0) {
  console.error(`\n${problems.length} budget problem(s):\n  ${problems.join("\n  ")}`);
  if (!reportOnly) process.exitCode = 1;
} else if (!asJson) {
  console.log("\nAll performance budgets met.");
}
