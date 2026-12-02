#!/usr/bin/env node
// Proves that templates/base works as a standalone application outside this monorepo.
//
// It copies the canonical template to a temporary directory, installs dependencies from the npm
// registry (network required), and validates:
//   - dependency installation, ESLint, Prettier, TypeScript, and the production build;
//   - the production server starts and renders the home page; the playground-only design system
//     showcase and networking demo (pages and /api/playground routes) are absent;
//   - the networking layer: the focused tests in quality-fixtures/api-*.test.mjs run against the
//     copy, the API configuration is optional, `serverApi` and `clientApi` work in a production
//     build, the private backend URL never reaches client bundles, and a Client Component that
//     imports the server entry point fails both ESLint and the build;
//   - state management: the focused tests in quality-fixtures/state-*.test.mjs run against the
//     copy, the TanStack Query Devtools are absent from the production client bundles, and the
//     example feature (people showcase and its fixture API) is not part of the template;
//   - forms and data tables: the focused tests in quality-fixtures/forms-*.test.mjs and
//     data-table-*.test.mjs run against the copy, and the projects showcase and its fixture API
//     are not served;
//   - internationalization and SEO: the focused tests in quality-fixtures/i18n-*.test.mjs and
//     seo-*.test.mjs run against the copy; unprefixed URLs redirect to a locale (cookie,
//     Accept-Language, default; query kept), /en and /tr are prerendered with `lang`, localized
//     content, and localized not-found pages; without an indexing decision every page is noindex
//     (meta tag and `X-Robots-Tag`) and robots.txt/sitemap.xml advertise nothing; a build with
//     an explicit decision emits canonical, hreflang, x-default, JSON-LD, robots.txt, and the
//     sitemap, and the same build started as staging is noindex at runtime;
//   - security and error handling: the focused tests in quality-fixtures/security-*.test.mjs run
//     against the copy; pages, redirects, not-found and API responses carry the static CSP and
//     security headers without `X-Powered-By`, and HSTS only on an https build; a `CSP_MODE=nonce`
//     build sends a fresh nonce per request, ignores a client-supplied nonce, and puts it on
//     framework scripts; a failing page renders the localized error page without leaking the
//     error message;
//   - components.json resolves to the template's shadcn/ui, cn, and global stylesheet paths;
//   - architecture rules: valid imports pass and a deliberately invalid import fails;
//   - no unpublished workspace dependency and no monorepo-relative configuration paths;
//   - Git hook lifecycle: no repository, no git binary, CI, HUSKY=0, and omitted dev dependencies
//     never fail installation;
//   - hook behavior in a throw-away Git repository: staged-file linting and formatting, preservation
//     of unstaged changes, and Conventional Commit validation.
//
// Nothing here touches this repository's Git state or working tree.
//
// Usage: node scripts/validate-standalone-template.mjs [--keep]

import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(repoRoot, "templates", "base");
const keep = process.argv.includes("--keep");

const baseEnv = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
// Lifecycle tests must observe the real defaults, so ambient CI/HUSKY settings are removed.
delete baseEnv.CI;
delete baseEnv.HUSKY;

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok });
  process.stdout.write(`${ok ? "✔" : "✖"} ${name}${!ok && detail ? `\n${indent(detail)}` : ""}\n`);
}

function indent(text) {
  return text
    .trimEnd()
    .split("\n")
    .map((line) => `    ${line}`)
    .join("\n");
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", env: baseEnv, ...options });
  return {
    status: result.status ?? (result.error ? 127 : 1),
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

function check(name, command, args, options, expectation = (result) => result.status === 0) {
  const result = run(command, args, options);
  record(name, expectation(result), result.output.split("\n").slice(-25).join("\n"));
  return result;
}

const tempRoot = realpathSync(os.tmpdir());
const appDir = path.join(
  realpathSync(mkdtempSync(path.join(tempRoot, "next-foundation-standalone-"))),
  "app",
);

function cleanup() {
  const parent = path.dirname(appDir);
  if (keep) {
    process.stdout.write(`\nKept ${appDir}\n`);
  } else if (
    path.dirname(parent) === tempRoot &&
    path.basename(parent).startsWith("next-foundation-standalone-")
  ) {
    rmSync(parent, { recursive: true, force: true });
  }
}

function listTextFiles(root) {
  const skipped = new Set(["node_modules", ".next", ".git", "pnpm-lock.yaml"]);
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (skipped.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (!/\.(svg|ico|png|jpg)$/.test(entry.name)) files.push(full);
    }
  };
  walk(root);
  return files;
}

function write(relativePath, contents) {
  const target = path.join(appDir, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, contents);
}

function git(args, options = {}) {
  return run("git", args, { cwd: appDir, ...options });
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

/** `{ "script-src": ["'self'", ...], ... }` for a CSP header value. */
function cspDirectives(policy) {
  return Object.fromEntries(
    (policy ?? "")
      .split(";")
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources]),
  );
}

/** Differences from the default (`CSP_MODE=static`) security headers; empty when they match. */
function staticSecurityHeaderProblems(headers) {
  const problems = [];
  const expect = (name, value) => {
    if (headers.get(name) !== value) problems.push(`${name}: ${headers.get(name)}`);
  };
  expect("x-content-type-options", "nosniff");
  expect("referrer-policy", "strict-origin-when-cross-origin");
  expect("x-frame-options", "DENY");
  expect("cross-origin-opener-policy", "same-origin");
  if (!headers.get("permissions-policy")?.includes("camera=()")) {
    problems.push(`permissions-policy: ${headers.get("permissions-policy")}`);
  }
  if (headers.get("x-powered-by") !== null) problems.push("x-powered-by is sent");
  if (headers.get("content-security-policy-report-only") !== null) {
    problems.push("the policy is report-only by default");
  }
  const csp = cspDirectives(headers.get("content-security-policy"));
  const sources = (name) => (csp[name] ?? []).join(" ");
  const expected = {
    "default-src": "'self'",
    "script-src": "'self' 'unsafe-inline'",
    "object-src": "'none'",
    "base-uri": "'none'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
  };
  for (const [name, value] of Object.entries(expected)) {
    if (sources(name) !== value) problems.push(`${name}: ${sources(name) || "missing"}`);
  }
  if (
    Object.values(csp)
      .flat()
      .some((source) => source === "*" || source === "'unsafe-eval'")
  ) {
    problems.push(`wildcard or 'unsafe-eval': ${headers.get("content-security-policy")}`);
  }
  return problems;
}

// Starts `next start` directly (not through pnpm) so the server process can be stopped reliably.
async function checkProductionServer() {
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
    { cwd: appDir, env: { ...baseEnv, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"] },
  );
  let output = "";
  server.stdout.on("data", (chunk) => (output += chunk));
  server.stderr.on("data", (chunk) => (output += chunk));

  try {
    let root;
    for (let attempt = 0; attempt < 60 && !root; attempt += 1) {
      try {
        root = await fetch(`${origin}/`, { redirect: "manual" });
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    record("production server starts (next start)", Boolean(root), output);
    if (!root) return;

    const redirectOf = async (route, headers = {}) => {
      const response = await fetch(`${origin}${route}`, { redirect: "manual", headers });
      return `${response.status} ${response.headers.get("location")?.replace(origin, "") ?? ""}`;
    };
    const redirects = {
      default: await redirectOf("/"),
      acceptLanguage: await redirectOf("/", { "accept-language": "tr-TR,tr;q=0.9" }),
      cookie: await redirectOf("/", { cookie: "NEXT_LOCALE=tr" }),
      query: await redirectOf("/missing-page?page=2&sort=name"),
    };
    record(
      "unprefixed URLs redirect to a locale (default, Accept-Language, cookie, query kept)",
      redirects.default === "307 /en" &&
        redirects.acceptLanguage === "307 /tr" &&
        redirects.cookie === "307 /tr" &&
        redirects.query === "307 /en/missing-page?page=2&sort=name",
      JSON.stringify(redirects, null, 2),
    );

    for (const [locale, heading, themeLabel] of [
      ["en", "A server-first foundation for Next.js applications.", "Change theme"],
      ["tr", "Next.js uygulamaları için sunucu öncelikli bir temel.", "Temayı değiştir"],
    ]) {
      const home = await fetch(`${origin}/${locale}`, { redirect: "manual" });
      const html = await home.text();
      record(
        `/${locale} home page renders (200, lang, title, localized heading and theme switcher)`,
        home.status === 200 &&
          html.includes(`<html lang="${locale}" dir="ltr"`) &&
          html.includes("<title>Next Foundation</title>") &&
          html.includes(heading) &&
          html.includes(`aria-label="${themeLabel}"`),
        `status ${home.status}\n${html.slice(0, 500)}`,
      );
      record(
        `/${locale} is noindex without an explicit indexing decision (meta tag and X-Robots-Tag)`,
        html.includes('<meta name="robots" content="noindex, nofollow"/>') &&
          home.headers.get("x-robots-tag") === "noindex, nofollow" &&
          !html.includes('rel="canonical"') &&
          !html.includes("application/ld+json"),
        `x-robots-tag: ${home.headers.get("x-robots-tag")}\n${html.slice(0, 800)}`,
      );
    }

    // Next.js answers `notFound()` outside a Suspense boundary with a 404 error shell and renders the
    // not-found UI in the browser from the inlined RSC payload, so the payload is what is checked.
    const localizedMissing = await fetch(`${origin}/tr/does-not-exist`, { redirect: "manual" });
    const localizedMissingHtml = await localizedMissing.text();
    record(
      "unknown localized paths render the localized not-found page (404, noindex)",
      localizedMissing.status === 404 &&
        localizedMissingHtml.includes('<meta name="robots" content="noindex"/>') &&
        localizedMissing.headers.get("x-robots-tag") === "noindex, nofollow" &&
        localizedMissingHtml.includes('\\"lang\\":\\"tr\\"') &&
        localizedMissingHtml.includes("Sayfa bulunamadı"),
      `status ${localizedMissing.status}\n${localizedMissingHtml.slice(0, 500)}`,
    );
    const unprefixedMissing = await fetch(`${origin}/de/products`, { redirect: "manual" });
    record(
      "unsupported locale prefixes are treated as paths of the detected locale (no loop)",
      unprefixedMissing.status === 307 &&
        unprefixedMissing.headers.get("location")?.endsWith("/en/de/products") === true,
      `status ${unprefixedMissing.status} ${unprefixedMissing.headers.get("location")}`,
    );
    const fileMissing = await fetch(`${origin}/missing-file.txt`, { redirect: "manual" });
    const fileMissingHtml = await fileMissing.text();
    record(
      "paths outside the Proxy render the root not-found page in the default locale (404)",
      fileMissing.status === 404 &&
        fileMissingHtml.includes('<meta name="robots" content="noindex"/>') &&
        fileMissingHtml.includes('\\"lang\\":\\"en\\"') &&
        fileMissingHtml.includes("Page not found"),
      `status ${fileMissing.status}\n${fileMissingHtml.slice(0, 500)}`,
    );

    const robots = await fetch(`${origin}/robots.txt`);
    const robotsText = await robots.text();
    record(
      "robots.txt allows crawling but advertises no sitemap when not indexable",
      robots.status === 200 &&
        /User-Agent: \*\nAllow: \//.test(robotsText) &&
        !robotsText.includes("Sitemap:"),
      robotsText,
    );
    const sitemap = await fetch(`${origin}/sitemap.xml`);
    const sitemapText = await sitemap.text();
    record(
      "sitemap.xml lists no URLs when not indexable",
      sitemap.status === 200 && !sitemapText.includes("<url>"),
      sitemapText,
    );
    const apiResponse = await fetch(`${origin}/api/does-not-exist`, { redirect: "manual" });
    record(
      "API paths bypass locale routing (no redirect)",
      apiResponse.status === 404 && apiResponse.headers.get("location") === null,
      `status ${apiResponse.status} ${apiResponse.headers.get("location")}`,
    );

    const securityResponses = {
      page: await fetch(`${origin}/en`, { redirect: "manual" }),
      redirect: await fetch(`${origin}/`, { redirect: "manual" }),
      notFound: await fetch(`${origin}/en/does-not-exist`, { redirect: "manual" }),
      api: await fetch(`${origin}/api/does-not-exist`, { redirect: "manual" }),
    };
    const securityProblems = Object.entries(securityResponses).flatMap(([name, response]) =>
      staticSecurityHeaderProblems(response.headers).map((problem) => `${name}: ${problem}`),
    );
    record(
      "pages, redirects, not-found and API responses carry the static CSP and security headers",
      securityProblems.length === 0,
      securityProblems.join("\n"),
    );
    record(
      "plain-HTTP production servers send no HSTS and no upgrade-insecure-requests",
      securityResponses.page.headers.get("strict-transport-security") === null &&
        !securityResponses.page.headers
          .get("content-security-policy")
          ?.includes("upgrade-insecure-requests"),
      String(securityResponses.page.headers.get("content-security-policy")),
    );

    for (const route of [
      "/design-system",
      "/en/design-system",
      "/showcase",
      "/en/showcase",
      "/tr/showcase/i18n",
      "/showcase/dashboard",
      "/showcase/networking",
      "/showcase/state",
      "/showcase/auth",
      "/showcase/auth/login",
      "/showcase/auth/protected",
      "/showcase/auth/admin",
      "/showcase/data-management",
      "/api/playground/items",
      "/api/playground/people",
      "/api/playground/auth-session",
      "/api/playground/projects",
    ]) {
      const response = await fetch(`${origin}${route}`);
      record(
        `playground-only ${route} route is not served`,
        response.status === 404,
        `status ${response.status}`,
      );
    }
  } finally {
    server.kill("SIGTERM");
  }
}

// Starts `next start` for the copy with extra environment variables and runs `callback(origin)`.
async function withProductionServer(extraEnv, callback) {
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
      env: { ...baseEnv, NODE_ENV: "production", ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  server.stdout.on("data", (chunk) => (output += chunk));
  server.stderr.on("data", (chunk) => (output += chunk));
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        await fetch(`${origin}/`);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    return await callback(origin, () => output);
  } finally {
    server.kill("SIGTERM");
  }
}

function listFilesRecursive(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(full);
    }
  };
  walk(root);
  return files;
}

// Networking layer in a production build. Temporary probe routes exercise both entry points and
// are removed afterwards. The API configuration is optional everywhere except where a client is
// actually used (the main build above ran without any API variables).
async function checkNetworkingLayer() {
  const privateMarker = "private-backend-marker";
  const publicMarker = "public-api-marker";
  const authSecretMarker = "standalone-secret-key-at-least-32-characters-long";
  const probes = [
    "src/app/[locale]/probe-server",
    "src/app/[locale]/probe-client",
    "src/app/probe-leak",
    "src/app/probe-auth-leak",
  ];
  const removeProbes = () => {
    for (const probe of probes) rmSync(path.join(appDir, probe), { recursive: true, force: true });
  };

  const backend = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ greeting: "hello-from-backend", path: request.url }));
  });
  await new Promise((resolve) => backend.listen(0, "127.0.0.1", resolve));
  const backendPort = backend.address().port;

  try {
    write(
      "src/app/[locale]/probe-server/page.tsx",
      `import { connection } from "next/server";

import { isApiError } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";

export default async function Page() {
  await connection();
  try {
    const data = await serverApi.get<{ greeting: string; path: string }>("/ping", { timeout: 5000, cache: "no-store" });
    return <p>{\`ok greeting=\${data.greeting} path=\${data.path}\`}</p>;
  } catch (error) {
    return <p>{\`failed kind=\${isApiError(error) ? error.kind : "other"}\`}</p>;
  }
}
`,
    );
    write(
      "src/app/[locale]/probe-client/page.tsx",
      `import { Probe } from "./probe";

export default function Page() {
  return <Probe />;
}
`,
    );
    write(
      "src/app/[locale]/probe-client/probe.tsx",
      `"use client";

import { useEffect, useState } from "react";

import { clientApi } from "@/lib/api/client";

export function Probe() {
  const [state, setState] = useState("idle");
  useEffect(() => {
    clientApi.get("/ping").then(
      () => setState("ok"),
      () => setState("failed"),
    );
  }, []);
  return <p>{state}</p>;
}
`,
    );

    const build = run("pnpm", ["run", "build"], {
      cwd: appDir,
      env: {
        ...baseEnv,
        API_BASE_URL: `https://${privateMarker}.invalid/internal`,
        NEXT_PUBLIC_API_BASE_URL: `https://${publicMarker}.example.com/v1`,
        AUTH_SECRET: authSecretMarker,
      },
    });
    record(
      "production build with both entry points and API variables set",
      build.status === 0,
      build.output.split("\n").slice(-25).join("\n"),
    );
    if (build.status !== 0) return;

    const clientFiles = listFilesRecursive(path.join(appDir, ".next/static")).filter((file) =>
      /\.(js|css|html|json)$/.test(file),
    );
    const clientText = clientFiles.map((file) => readFileSync(file, "utf8")).join("\n");
    record(
      "NEXT_PUBLIC_API_BASE_URL is inlined into client bundles at build time",
      clientText.includes(publicMarker),
    );
    record(
      "the private API_BASE_URL and AUTH_SECRET never reach client bundles",
      !clientText.includes(privateMarker) &&
        !clientText.includes(authSecretMarker) &&
        !clientText.includes("server-only"),
    );

    await withProductionServer({}, async (origin, getOutput) => {
      const page = await fetch(`${origin}/en/probe-server`);
      const html = await page.text();
      record(
        "serverApi without API_BASE_URL fails clearly at first use (the app still starts)",
        page.status === 200 && html.includes("failed kind=invalid-request"),
        `${html.slice(0, 300)}\n${getOutput()}`,
      );
      const clientPage = await fetch(`${origin}/en/probe-client`);
      record("a Client Component using clientApi renders", clientPage.status === 200);
    });

    await withProductionServer(
      { API_BASE_URL: `http://127.0.0.1:${backendPort}/api` },
      async (origin, getOutput) => {
        const html = await (await fetch(`${origin}/en/probe-server`)).text();
        record(
          "serverApi reaches the configured backend and preserves the base path prefix",
          html.includes("ok greeting=hello-from-backend path=/api/ping"),
          `${html.slice(0, 300)}\n${getOutput()}`,
        );
      },
    );

    // A Client Component importing the server entry point must fail ESLint and the build.
    write(
      "src/app/probe-leak/page.tsx",
      `import { Leak } from "./leak";

export default function Page() {
  return <Leak />;
}
`,
    );
    write(
      "src/app/probe-leak/leak.tsx",
      `"use client";

import { serverApi } from "@/lib/api/server";

export function Leak() {
  return <button onClick={() => void serverApi.get("/x")}>leak</button>;
}
`,
    );
    check(
      "ESLint rejects a Client Component that imports the server API entry point",
      "pnpm",
      ["exec", "eslint", "src/app/probe-leak/leak.tsx"],
      { cwd: appDir },
      (result) =>
        result.status !== 0 && result.output.includes("local/no-server-imports-in-client"),
    );
    check(
      "the build rejects a Client Component that imports the server API entry point",
      "pnpm",
      ["run", "build"],
      { cwd: appDir },
      (result) => result.status !== 0 && /server-only|Server Only/i.test(result.output),
    );
    rmSync(path.join(appDir, "src/app/probe-leak"), { recursive: true, force: true });

    // A Client Component importing the server auth session module must also fail ESLint and the build.
    write(
      "src/app/probe-auth-leak/page.tsx",
      `import { AuthLeak } from "./leak";

export default function Page() {
  return <AuthLeak />;
}
`,
    );
    write(
      "src/app/probe-auth-leak/leak.tsx",
      `"use client";

import { getSession } from "@/lib/auth/server/session";

export function AuthLeak() {
  return <button onClick={() => void getSession()}>leak</button>;
}
`,
    );
    check(
      "ESLint rejects a Client Component that imports a server auth module",
      "pnpm",
      ["exec", "eslint", "src/app/probe-auth-leak/leak.tsx"],
      { cwd: appDir },
      (result) =>
        result.status !== 0 && result.output.includes("local/no-server-imports-in-client"),
    );
    check(
      "the build rejects a Client Component that imports a server auth module",
      "pnpm",
      ["run", "build"],
      { cwd: appDir },
      (result) => result.status !== 0 && /server-only|Server Only/i.test(result.output),
    );
  } finally {
    removeProbes();
    await new Promise((resolve) => backend.close(resolve));
  }
}

// SEO in a production build with an explicit indexing decision, then the same build started with
// staging variables: the Proxy evaluates the policy per request and must add `X-Robots-Tag`.
async function checkIndexableProduction() {
  const siteUrl = "https://www.example.com";
  const indexingEnv = {
    NEXT_PUBLIC_APP_URL: siteUrl,
    DEPLOYMENT_ENV: "production",
    SITE_INDEXING: "index",
  };
  const build = run("pnpm", ["run", "build"], { cwd: appDir, env: { ...baseEnv, ...indexingEnv } });
  record(
    "production build with an explicit indexing decision",
    build.status === 0,
    build.output.split("\n").slice(-25).join("\n"),
  );
  if (build.status !== 0) return;

  await withProductionServer(indexingEnv, async (origin, getOutput) => {
    const page = await fetch(`${origin}/tr`, { redirect: "manual" });
    const html = await page.text();
    const link = (rel, hreflang, href) =>
      new RegExp(
        `<link rel="${rel}"${hreflang ? ` hreflang="${hreflang}"` : ""} href="${href}"/>`,
        "i",
      ).test(html);
    record(
      "indexable /tr: robots index, canonical, hreflang alternates, x-default, og:locale",
      page.status === 200 &&
        html.includes('<meta name="robots" content="index, follow"/>') &&
        link("canonical", undefined, `${siteUrl}/tr`) &&
        link("alternate", "en", `${siteUrl}/en`) &&
        link("alternate", "tr", `${siteUrl}/tr`) &&
        link("alternate", "x-default", siteUrl) &&
        html.includes('<meta property="og:locale" content="tr_TR"/>') &&
        html.includes('<meta property="og:locale:alternate" content="en_US"/>') &&
        html.includes(`<meta property="og:url" content="${siteUrl}/tr"/>`) &&
        html.includes(`<meta property="og:image" content="${siteUrl}/tr/opengraph-image`) &&
        page.headers.get("x-robots-tag") === null,
      `status ${page.status} x-robots-tag ${page.headers.get("x-robots-tag")}\n${html.slice(0, 2500)}\n${getOutput()}`,
    );
    record(
      "an https build sends HSTS (no preload or subdomains by default) and upgrades insecure requests",
      page.headers.get("strict-transport-security") === "max-age=31536000" &&
        "upgrade-insecure-requests" in cspDirectives(page.headers.get("content-security-policy")),
      `hsts ${page.headers.get("strict-transport-security")}\n${page.headers.get("content-security-policy")}`,
    );
    const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(
      (match) => JSON.parse(match[1]),
    );
    record(
      "indexable /tr renders WebSite JSON-LD only (no invented Organization)",
      jsonLd.length === 1 &&
        jsonLd[0]["@type"] === "WebSite" &&
        jsonLd[0].url === `${siteUrl}/tr` &&
        jsonLd[0].inLanguage === "tr",
      JSON.stringify(jsonLd),
    );

    const robots = await (await fetch(`${origin}/robots.txt`)).text();
    record(
      "indexable robots.txt disallows /api/ and advertises the sitemap",
      robots.includes("Disallow: /api/") && robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`),
      robots,
    );
    const sitemap = await (await fetch(`${origin}/sitemap.xml`)).text();
    record(
      "indexable sitemap.xml lists every locale with hreflang alternates and nothing private",
      sitemap.includes(`<loc>${siteUrl}/en</loc>`) &&
        sitemap.includes(`<loc>${siteUrl}/tr</loc>`) &&
        /hreflang="x-default"\s+href="https:\/\/www\.example\.com"/.test(sitemap) &&
        !/showcase|design-system|\/api|login/.test(sitemap),
      sitemap,
    );
    const image = await fetch(`${origin}/en/opengraph-image`);
    record(
      "the Open Graph image renders as PNG without network access",
      image.status === 200 && image.headers.get("content-type") === "image/png",
      `status ${image.status} ${image.headers.get("content-type")}\n${getOutput()}`,
    );
  });

  await withProductionServer({ ...indexingEnv, DEPLOYMENT_ENV: "staging" }, async (origin) => {
    const page = await fetch(`${origin}/en`, { redirect: "manual" });
    const redirect = await fetch(`${origin}/`, { redirect: "manual" });
    record(
      "the same build started as staging is noindex at runtime (X-Robots-Tag on pages and redirects)",
      page.headers.get("x-robots-tag") === "noindex, nofollow" &&
        redirect.headers.get("x-robots-tag") === "noindex, nofollow",
      `page ${page.headers.get("x-robots-tag")} redirect ${redirect.headers.get("x-robots-tag")}`,
    );
  });
}

// The opt-in nonce policy and the localized error page, in one production build. A temporary probe
// page throws an error whose message must never reach the browser; it is removed afterwards.
async function checkNonceModeAndErrorPages() {
  const leakMarker = "probe-credential-0001";
  const probe = "src/app/[locale]/probe-error";
  write(
    `${probe}/page.tsx`,
    `import { connection } from "next/server";

export default async function Page() {
  await connection();
  throw new Error("probe failure for ${leakMarker}");
}
`,
  );
  try {
    const nonceEnv = { CSP_MODE: "nonce" };
    const build = run("pnpm", ["run", "build"], { cwd: appDir, env: { ...baseEnv, ...nonceEnv } });
    record(
      "production build with CSP_MODE=nonce",
      build.status === 0,
      build.output.split("\n").slice(-25).join("\n"),
    );
    if (build.status !== 0) return;

    await withProductionServer(nonceEnv, async (origin, getOutput) => {
      const first = await fetch(`${origin}/en`, { headers: { "x-nonce": "client-chosen" } });
      const html = await first.text();
      const second = await fetch(`${origin}/en`);
      const policy = first.headers.get("content-security-policy");
      const scriptSrc = cspDirectives(policy)["script-src"] ?? [];
      const nonce = scriptSrc.find((source) => source.startsWith("'nonce-"))?.slice(7, -1);
      const scriptTags = [...html.matchAll(/<script\b[^>]*>/g)].map(([tag]) => tag);
      record(
        "nonce mode: a fresh nonce per request with 'strict-dynamic' and no inline allowance",
        first.status === 200 &&
          nonce !== undefined &&
          nonce !== "client-chosen" &&
          scriptSrc.includes("'strict-dynamic'") &&
          !scriptSrc.includes("'unsafe-inline'") &&
          !policy.includes("'unsafe-eval'") &&
          second.headers.get("content-security-policy") !== policy,
        `${policy}\n${second.headers.get("content-security-policy")}`,
      );
      record(
        "nonce mode: every script in the page carries the request's nonce",
        nonce !== undefined &&
          scriptTags.length > 0 &&
          scriptTags.every((tag) => tag.includes(`nonce="${nonce}"`)),
        scriptTags.filter((tag) => !tag.includes(`nonce="${nonce}"`)).join("\n"),
      );
      const redirect = await fetch(`${origin}/`, { redirect: "manual" });
      record(
        "nonce mode: Proxy redirects carry the policy and the other security headers",
        redirect.status === 307 &&
          redirect.headers.get("content-security-policy")?.includes("'strict-dynamic'") === true &&
          redirect.headers.get("x-content-type-options") === "nosniff",
        `${redirect.status} ${redirect.headers.get("content-security-policy")}`,
      );

      const failing = await fetch(`${origin}/tr/probe-error`, { redirect: "manual" });
      const failingHtml = await failing.text();
      record(
        "a failing page answers 500 with the localized error page and no error message",
        failing.status === 500 &&
          failingHtml.includes("Bir sorun oluştu") &&
          !failingHtml.includes(leakMarker) &&
          failing.headers.get("content-security-policy") !== null,
        `status ${failing.status}\n${failingHtml.slice(0, 800)}`,
      );
      record(
        "the server log keeps the original error for operators",
        getOutput().includes(leakMarker),
        getOutput().slice(-1500),
      );
    });
  } finally {
    rmSync(path.join(appDir, probe), { recursive: true, force: true });
  }
}

async function main() {
  // ---------------------------------------------------------------- copy and install
  cpSync(templateDir, appDir, {
    recursive: true,
    filter: (source) => !["node_modules", ".next"].includes(path.basename(source)),
  });
  record(
    "copied templates/base outside the monorepo",
    existsSync(path.join(appDir, "package.json")),
  );

  const install = check("pnpm install (no Git repository present)", "pnpm", ["install"], {
    cwd: appDir,
  });
  record(
    "install without a Git repository reports skipped hooks instead of failing",
    install.status === 0 && /Git hooks not installed: \.git can't be found/.test(install.output),
    install.output,
  );

  // ---------------------------------------------------------------- standalone guarantees
  const manifest = JSON.parse(readFileSync(path.join(appDir, "package.json"), "utf8"));
  const declared = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies });
  const unpublished = declared.filter(
    ([name, specifier]) =>
      name.startsWith("@next-foundation/") ||
      ["create-next-foundation", "next-foundation-cli"].includes(name) ||
      /^(workspace|link|file|portal|catalog):/.test(specifier),
  );
  record(
    "package.json has no unpublished workspace dependency",
    unpublished.length === 0,
    JSON.stringify(unpublished),
  );

  const lockfile = existsSync(path.join(appDir, "pnpm-lock.yaml"))
    ? readFileSync(path.join(appDir, "pnpm-lock.yaml"), "utf8")
    : "";
  record(
    "lockfile references no workspace or linked package",
    !/workspace:|link:\.\./.test(lockfile),
  );

  const monorepoReference = /@next-foundation\/|packages\/shared-config|workspace:|catalog:/;
  // Relative paths are fine while they stay inside the app (for example `../../.next` from
  // src/styles); only paths that resolve outside it would depend on the monorepo layout.
  const escapesApp = (file, contents) =>
    [...contents.matchAll(/(?:\.\.\/)+[^\s"'`)]*/g)].some(([relative]) =>
      path.relative(appDir, path.resolve(path.dirname(file), relative)).startsWith(".."),
    );
  const offenders = listTextFiles(appDir)
    .filter((file) => !file.endsWith("README.md"))
    .filter((file) => {
      const contents = readFileSync(file, "utf8");
      return monorepoReference.test(contents) || escapesApp(file, contents);
    })
    .map((file) => path.relative(appDir, file));
  record(
    "no monorepo-relative configuration paths or package references",
    offenders.length === 0,
    offenders.join("\n"),
  );

  // ---------------------------------------------------------------- quality gates
  check("prettier --check (format:check)", "pnpm", ["run", "format:check"], { cwd: appDir });
  check("eslint (lint)", "pnpm", ["run", "lint"], { cwd: appDir });
  check("tsc (typecheck)", "pnpm", ["run", "typecheck"], { cwd: appDir });

  // The same networking tests that run in the monorepo, pointed at this copy and its dependencies.
  const apiTests = readdirSync(path.join(repoRoot, "quality-fixtures"))
    .filter((name) => /^api-.+\.test\.mjs$/.test(name))
    .map((name) => path.join("quality-fixtures", name));
  check(
    `focused networking tests pass against the standalone copy (${apiTests.length} files)`,
    process.execPath,
    ["--test", ...apiTests],
    { cwd: repoRoot, env: { ...baseEnv, NEXT_FOUNDATION_API_TEMPLATE: appDir } },
  );

  // The state management tests of the monorepo, pointed at this copy. The example feature tests
  // skip themselves because the playground overlay is not part of a standalone application.
  const stateTests = readdirSync(path.join(repoRoot, "quality-fixtures"))
    .filter((name) => /^state-.+\.test\.mjs$/.test(name))
    .map((name) => path.join("quality-fixtures", name));
  check(
    `focused state management tests pass against the standalone copy (${stateTests.length} files)`,
    process.execPath,
    ["--test", ...stateTests],
    { cwd: repoRoot, env: { ...baseEnv, NEXT_FOUNDATION_API_TEMPLATE: appDir } },
  );

  const authTests = readdirSync(path.join(repoRoot, "quality-fixtures"))
    .filter((name) => /^auth-.+\.test\.mjs$/.test(name))
    .map((name) => path.join("quality-fixtures", name));
  check(
    `focused authentication & authorization tests pass against the standalone copy (${authTests.length} files)`,
    process.execPath,
    ["--test", ...authTests],
    { cwd: repoRoot, env: { ...baseEnv, NEXT_FOUNDATION_API_TEMPLATE: appDir } },
  );

  // The forms and data table tests, pointed at this copy (the example feature tests skip themselves).
  const dataManagementTests = readdirSync(path.join(repoRoot, "quality-fixtures"))
    .filter((name) => /^(forms|data-table)-.+\.test\.mjs$/.test(name))
    .map((name) => path.join("quality-fixtures", name));
  check(
    `focused forms & data table tests pass against the standalone copy (${dataManagementTests.length} files)`,
    process.execPath,
    ["--test", ...dataManagementTests],
    { cwd: repoRoot, env: { ...baseEnv, NEXT_FOUNDATION_API_TEMPLATE: appDir } },
  );

  // The i18n and SEO tests, pointed at this copy (the playground checks skip themselves).
  const i18nSeoTests = readdirSync(path.join(repoRoot, "quality-fixtures"))
    .filter((name) => /^(i18n|seo)-.+\.test\.mjs$/.test(name))
    .map((name) => path.join("quality-fixtures", name));
  check(
    `focused i18n & SEO tests pass against the standalone copy (${i18nSeoTests.length} files)`,
    process.execPath,
    ["--test", ...i18nSeoTests],
    { cwd: repoRoot, env: { ...baseEnv, NEXT_FOUNDATION_API_TEMPLATE: appDir } },
  );

  // The security and error handling tests, pointed at this copy (the playground checks skip themselves).
  const securityTests = readdirSync(path.join(repoRoot, "quality-fixtures"))
    .filter((name) => /^security-.+\.test\.mjs$/.test(name))
    .map((name) => path.join("quality-fixtures", name));
  check(
    `focused security & error handling tests pass against the standalone copy (${securityTests.length} files)`,
    process.execPath,
    ["--test", ...securityTests],
    { cwd: repoRoot, env: { ...baseEnv, NEXT_FOUNDATION_API_TEMPLATE: appDir } },
  );

  // Architecture: valid imports pass, a deliberately invalid import fails. Files are removed after.
  write(
    "src/features/demo/components/demo.tsx",
    `export function Demo() {\n  return <p>demo</p>;\n}\n`,
  );
  write("src/features/demo/index.ts", `export { Demo } from "./components/demo";\n`);
  write(
    "src/app/demo-valid/page.tsx",
    `import { Demo } from "@/features/demo";\n\nexport default function Page() {\n  return <Demo />;\n}\n`,
  );
  write(
    "src/app/demo-invalid/page.tsx",
    `import { Demo } from "@/features/demo/components/demo";\n\nexport default function Page() {\n  return <Demo />;\n}\n`,
  );
  check(
    "valid feature public-API import passes ESLint",
    "pnpm",
    ["exec", "eslint", "src/app/demo-valid/page.tsx"],
    {
      cwd: appDir,
    },
  );
  check(
    "deliberately invalid deep feature import fails ESLint (boundaries/dependencies)",
    "pnpm",
    ["exec", "eslint", "src/app/demo-invalid/page.tsx"],
    { cwd: appDir },
    (result) => result.status !== 0 && result.output.includes("boundaries/dependencies"),
  );
  rmSync(path.join(appDir, "src/app/demo-invalid"), { recursive: true });
  rmSync(path.join(appDir, "src/app/demo-valid"), { recursive: true });
  rmSync(path.join(appDir, "src/features"), { recursive: true });

  check("next build (build)", "pnpm", ["run", "build"], { cwd: appDir });
  record(
    "the localized home pages are statically prerendered without auth configuration",
    existsSync(path.join(appDir, ".next/server/app/en.html")) &&
      existsSync(path.join(appDir, ".next/server/app/tr.html")),
  );
  const clientChunks = listFilesRecursive(path.join(appDir, ".next/static")).filter((file) =>
    file.endsWith(".js"),
  );
  const devtoolsChunks = clientChunks.filter((file) =>
    /Open Tanstack query devtools|tsqd-/.test(readFileSync(file, "utf8")),
  );
  record(
    "production client bundles contain no TanStack Query Devtools",
    clientChunks.length > 0 && devtoolsChunks.length === 0,
    devtoolsChunks.map((file) => path.relative(appDir, file)).join("\n"),
  );
  await checkProductionServer();
  await checkNetworkingLayer();
  await checkIndexableProduction();
  await checkNonceModeAndErrorPages();

  // ---------------------------------------------------------------- design system
  record(
    "playground-only design system and layout showcases are absent",
    !existsSync(path.join(appDir, "src/app/design-system")) &&
      !existsSync(path.join(appDir, "src/app/showcase")) &&
      !existsSync(path.join(appDir, "src/app/[locale]/design-system")) &&
      !existsSync(path.join(appDir, "src/app/[locale]/showcase")) &&
      !existsSync(path.join(appDir, "src/app/api")) &&
      !existsSync(path.join(appDir, "playground-overlay")),
  );

  const shadcnInfo = check(
    "shadcn info resolves components.json",
    "pnpm",
    ["exec", "shadcn", "info", "--json"],
    { cwd: appDir },
  );
  let resolved = {};
  let config = {};
  try {
    const info = JSON.parse(shadcnInfo.output.slice(shadcnInfo.output.indexOf("{")));
    config = info.config ?? {};
    resolved = config.resolvedPaths ?? {};
  } catch {
    // Reported by the assertion below.
  }
  const expectedPaths = {
    ui: path.join(appDir, "src/components/ui"),
    utils: path.join(appDir, "src/utils/cn"),
    tailwindCss: path.join(appDir, "src/styles/globals.css"),
  };
  record(
    "shadcn paths point at src/components/ui, src/utils/cn.ts, and src/styles/globals.css",
    config.rsc === true &&
      Object.entries(expectedPaths).every(([key, expected]) => resolved[key] === expected) &&
      existsSync(expectedPaths.ui) &&
      existsSync(`${expectedPaths.utils}.ts`) &&
      existsSync(expectedPaths.tailwindCss),
    JSON.stringify({ rsc: config.rsc, resolved }, null, 2),
  );

  // ---------------------------------------------------------------- hook lifecycle
  const hooksPath = () => git(["config", "--get", "core.hooksPath"]).output.trim();

  check("git init", "git", ["init", "-q", "-b", "main"], { cwd: appDir });
  git(["config", "user.email", "validation@example.invalid"]);
  git(["config", "user.name", "Validation"]);

  const withCi = run("pnpm", ["run", "prepare"], { cwd: appDir, env: { ...baseEnv, CI: "true" } });
  record("prepare skips hook installation in CI", withCi.status === 0 && hooksPath() === "");

  const disabled = run("pnpm", ["run", "prepare"], {
    cwd: appDir,
    env: { ...baseEnv, HUSKY: "0" },
  });
  record(
    "prepare skips hook installation when HUSKY=0",
    disabled.status === 0 && hooksPath() === "",
  );

  const nodeDir = path.dirname(process.execPath);
  const noGitDir = mkdtempSync(path.join(tempRoot, "next-foundation-nogit-"));
  const withoutGit = run(process.execPath, ["scripts/prepare-hooks.mjs"], {
    cwd: appDir,
    env: { ...baseEnv, PATH: noGitDir },
  });
  rmSync(noGitDir, { recursive: true, force: true });
  record(
    "prepare succeeds when the git binary is unavailable",
    withoutGit.status === 0 &&
      /git command not found/.test(withoutGit.output) &&
      hooksPath() === "",
    `${nodeDir}\n${withoutGit.output}`,
  );

  const emptyDir = mkdtempSync(path.join(tempRoot, "next-foundation-nohusky-"));
  mkdirSync(path.join(emptyDir, "scripts"));
  cpSync(
    path.join(appDir, "scripts", "prepare-hooks.mjs"),
    path.join(emptyDir, "scripts", "prepare-hooks.mjs"),
  );
  const withoutHusky = run(process.execPath, ["scripts/prepare-hooks.mjs"], { cwd: emptyDir });
  rmSync(emptyDir, { recursive: true, force: true });
  record(
    "prepare succeeds when husky is not installed (omitted dev dependencies)",
    withoutHusky.status === 0 && /Git hooks not installed/.test(withoutHusky.output),
    withoutHusky.output,
  );

  const enabled = run("pnpm", ["run", "prepare"], { cwd: appDir });
  record(
    "prepare installs hooks in a Git repository",
    enabled.status === 0 && hooksPath() === ".husky/_",
    enabled.output,
  );

  // ---------------------------------------------------------------- hook behavior
  git(["add", "-A"]);
  check(
    "initial commit (hooks bypassed for the baseline only)",
    "git",
    ["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "chore: baseline"],
    {
      cwd: appDir,
    },
  );
  const commitCount = () => Number(git(["rev-list", "--count", "HEAD"]).output.trim());

  write(
    "src/lib/unsafe.ts",
    `async function save(): Promise<void> {\n  await Promise.resolve();\n}\n\nexport function run(): void {\n  save();\n}\n`,
  );
  git(["add", "src/lib/unsafe.ts"]);
  const before = commitCount();
  const blocked = git(["commit", "-m", "feat: add unsafe code"]);
  record(
    "pre-commit blocks staged code that fails ESLint",
    blocked.status !== 0 && commitCount() === before && /no-floating-promises/.test(blocked.output),
    blocked.output,
  );
  git(["reset", "-q", "HEAD", "src/lib/unsafe.ts"]);
  rmSync(path.join(appDir, "src/lib/unsafe.ts"));

  write("src/lib/tracked.ts", `export const tracked = 1;\n`);
  git(["add", "src/lib/tracked.ts"]);
  git(["-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "chore: add tracked file"]);

  write("src/lib/unformatted.ts", `export const   value   =   1\n`);
  write("src/lib/tracked.ts", `export const   tracked   =   2\n`); // unstaged change, must survive
  git(["add", "src/lib/unformatted.ts"]);
  const formatted = git(["commit", "-m", "feat: add unformatted file"]);
  const committed = git(["show", "HEAD:src/lib/unformatted.ts"]).output;
  record(
    "pre-commit formats staged files before committing",
    formatted.status === 0 && committed === "export const value = 1;\n",
    `${formatted.output}\n${committed}`,
  );
  record(
    "pre-commit preserves unrelated unstaged changes",
    readFileSync(path.join(appDir, "src/lib/tracked.ts"), "utf8") ===
      `export const   tracked   =   2\n` &&
      git(["status", "--porcelain", "src/lib/tracked.ts"]).output.startsWith(" M"),
  );
  git(["checkout", "--", "src/lib/tracked.ts"]);

  write("src/lib/message.ts", `export const message = "ok";\n`);
  git(["add", "src/lib/message.ts"]);
  const beforeMessage = commitCount();
  const badMessage = git(["commit", "-m", "added some stuff"]);
  record(
    "commit-msg rejects a non-conventional message",
    badMessage.status !== 0 &&
      commitCount() === beforeMessage &&
      /subject may not be empty|type may not be empty/.test(badMessage.output),
    badMessage.output,
  );
  const goodMessage = git(["commit", "-m", "feat(lib): add message constant"]);
  record(
    "commit-msg accepts a conventional message",
    goodMessage.status === 0 && commitCount() === beforeMessage + 1,
    goodMessage.output,
  );

  write("src/lib/skipped.ts", `export const skipped = "ok";\n`);
  git(["add", "src/lib/skipped.ts"]);
  const skipped = git(["commit", "-m", "not conventional on purpose"], {
    env: { ...baseEnv, HUSKY: "0" },
  });
  record("HUSKY=0 explicitly disables hooks at commit time", skipped.status === 0, skipped.output);
}

try {
  await main();
} catch (error) {
  record(`unexpected error: ${error instanceof Error ? error.message : String(error)}`, false);
} finally {
  cleanup();
}

const failed = results.filter((result) => !result.ok);
process.stdout.write(`\n${results.length - failed.length}/${results.length} checks passed.\n`);
process.exitCode = failed.length === 0 ? 0 : 1;
