// Shared setup for the authentication & authorization tests (auth-*.test.mjs).
//
// Follows the same Node.js native type-stripping approach as `state-harness.mjs`:
// copies `.ts` modules from `templates/base/src` (and `playground-overlay/src` when
// running inside the monorepo) into a temporary directory with a symlinked `node_modules`,
// maps `@/` and extensionless relative imports, maps `server-only` to its RSC no-op stub
// inside server-unit tests, and provides deterministic test doubles for `next/headers`,
// `next/navigation`, and `next/server`.
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

export const repoRoot = path.resolve(import.meta.dirname, "..");
const override = process.env.NEXT_FOUNDATION_API_TEMPLATE;

export const templateRoot = override
  ? path.resolve(override)
  : path.join(repoRoot, "templates/base");
export const modulesRoot = override
  ? path.resolve(override)
  : path.join(repoRoot, "apps/playground");
export const overlayRoot = path.join(repoRoot, "playground-overlay");
export const hasOverlay = !override;

assert.ok(
  existsSync(path.join(modulesRoot, "node_modules", "zod")),
  "Template dependencies are not installed. Run `pnpm playground:materialize && pnpm install` first.",
);

const prefix = "next-foundation-auth-";
const tempRoot = realpathSync(os.tmpdir());
export const workDir = realpathSync(mkdtempSync(path.join(tempRoot, prefix)));
after(() => {
  if (path.dirname(workDir) === tempRoot && path.basename(workDir).startsWith(prefix)) {
    rmSync(workDir, { recursive: true, force: true });
  }
});

export const srcRoot = path.join(workDir, "src");
const stubsRoot = path.join(workDir, "__stubs");

function copyTypeScript(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      copyTypeScript(path.join(from, entry.name), path.join(to, entry.name));
    } else if (/\.m?ts$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      copyFileSync(path.join(from, entry.name), path.join(to, entry.name));
    }
  }
}

copyTypeScript(path.join(templateRoot, "src"), srcRoot);
if (hasOverlay) copyTypeScript(path.join(overlayRoot, "src"), srcRoot);
mkdirSync(stubsRoot, { recursive: true });
symlinkSync(path.join(modulesRoot, "node_modules"), path.join(workDir, "node_modules"), "dir");
writeFileSync(path.join(workDir, "package.json"), '{ "type": "module" }\n');

// Deterministic stubs for Next.js runtime primitives so server helpers (`createNextAuthRuntime`,
// `protectGuestRoute`, `protectAuthorizedPage`, `authorizeRouteHandler`) can run in plain Node.
writeFileSync(path.join(stubsRoot, "server-only.mjs"), "export {};\n");

writeFileSync(
  path.join(stubsRoot, "next-headers.mjs"),
  `let activeJar = null;
let activeHeaders = new Headers();

export function __setNextRequestContext({ cookieJar = null, headers = new Headers() } = {}) {
  activeJar = cookieJar;
  activeHeaders = headers instanceof Headers ? headers : new Headers(headers);
}

export async function cookies() {
  if (!activeJar) {
    throw new Error("No active test cookie jar configured.");
  }
  return activeJar;
}

export async function headers() {
  return activeHeaders;
}
`,
);

writeFileSync(
  path.join(stubsRoot, "next-navigation.mjs"),
  `export class NextRedirectSignal extends Error {
  constructor(destination) {
    super(\`NEXT_REDIRECT:\${destination}\`);
    this.name = "NextRedirectSignal";
    this.destination = destination;
  }
}

export function redirect(destination) {
  throw new NextRedirectSignal(destination);
}
`,
);

writeFileSync(
  path.join(stubsRoot, "next-server.mjs"),
  `export class NextResponse extends Response {
  static json(body, init) {
    const headers = new Headers(init?.headers);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json; charset=utf-8");
    }
    return new NextResponse(JSON.stringify(body), { ...init, headers });
  }

  static redirect(url, init) {
    const status = typeof init === "number" ? init : (init?.status ?? 307);
    const headers = new Headers(typeof init === "object" ? init?.headers : undefined);
    headers.set("location", String(url));
    return new NextResponse(null, { status, headers });
  }

  static next(init) {
    return new NextResponse(null, { status: 200, ...init });
  }
}

export async function connection() {}
`,
);

writeFileSync(
  path.join(srcRoot, "__packages.mjs"),
  [
    'export * as reactQuery from "@tanstack/react-query";',
    'export * as zustand from "zustand/vanilla";',
    'export * as z from "zod";',
    'export * as nextHeaders from "next/headers";',
    'export * as nextNavigation from "next/navigation";',
  ].join("\n"),
);

const isFile = (file) => existsSync(file) && statSync(file).isFile();

function resolveWithExtensions(base) {
  return [base, `${base}.ts`, path.join(base, "index.ts")].find(isFile);
}

const stubSpecifiers = new Map([
  ["server-only", path.join(stubsRoot, "server-only.mjs")],
  ["next/headers", path.join(stubsRoot, "next-headers.mjs")],
  ["next/navigation", path.join(stubsRoot, "next-navigation.mjs")],
  ["next/server", path.join(stubsRoot, "next-server.mjs")],
]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const stub = stubSpecifiers.get(specifier);
    if (stub !== undefined) {
      return { url: pathToFileURL(stub).href, shortCircuit: true };
    }
    let base;
    if (specifier.startsWith("@/")) {
      base = path.join(srcRoot, specifier.slice(2));
    } else if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith(pathToFileURL(srcRoot).href)
    ) {
      base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    }
    const resolved = base === undefined ? undefined : resolveWithExtensions(base);
    if (resolved === undefined) return nextResolve(specifier, context);
    return { url: pathToFileURL(resolved).href, shortCircuit: true };
  },
});

export function importSource(relativePath) {
  return import(pathToFileURL(path.join(srcRoot, relativePath)).href);
}

export function loadPackages() {
  return importSource("__packages.mjs");
}

/**
 * In-memory cookie jar matching Next.js `ReadonlyRequestCookies` / `ResponseCookies`.
 * Supports read-only mode (simulating Server Component rendering where `.set()` throws).
 */
export function createCookieJar({ readOnly = false, initial = {} } = {}) {
  const entries = new Map();
  const writes = [];
  for (const [name, value] of Object.entries(initial)) {
    entries.set(name, { name, value: String(value), options: {} });
  }

  return {
    writes,
    entries,
    get(name) {
      const hit = entries.get(name);
      return hit ? { name: hit.name, value: hit.value } : undefined;
    },
    set(name, value, options = {}) {
      if (readOnly) {
        throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
      }
      writes.push({ name, value, options });
      if (
        value === "" &&
        (options.maxAge === 0 || (options.expires && options.expires.getTime() === 0))
      ) {
        entries.delete(name);
      } else {
        entries.set(name, { name, value, options });
      }
    },
  };
}
