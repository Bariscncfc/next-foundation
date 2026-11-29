// Shared setup for the state management tests (state-*.test.mjs).
//
// The template's TypeScript is loaded by Node.js through type stripping. Every `.ts` file of
// templates/base/src (and, unless a standalone copy is tested, of playground-overlay/src) is
// copied into a throw-away `src/` directory together with a symlink to the installed
// `node_modules`, and a resolver hook maps the `@/` alias and extensionless relative imports the
// way the bundler does. `.tsx` files are not loaded: JSX needs a compiler, so components and
// providers are covered by the type-check, lint fixtures, structure tests, and the production build.
//
// By default the tests use templates/base and the dependencies installed for apps/playground
// (`pnpm playground:materialize && pnpm install`). Set NEXT_FOUNDATION_API_TEMPLATE to a standalone
// copy of the template (with installed dependencies) to run the template tests against it; the
// example feature in the playground overlay is then not available.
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

const repoRoot = path.resolve(import.meta.dirname, "..");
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
  existsSync(path.join(modulesRoot, "node_modules", "@tanstack", "react-query")),
  "Template dependencies are not installed. Run `pnpm playground:materialize && pnpm install` first.",
);

const prefix = "next-foundation-state-";
const tempRoot = realpathSync(os.tmpdir());
const workDir = realpathSync(mkdtempSync(path.join(tempRoot, prefix)));
after(() => {
  if (path.dirname(workDir) === tempRoot && path.basename(workDir).startsWith(prefix)) {
    rmSync(workDir, { recursive: true, force: true });
  }
});

export const srcRoot = path.join(workDir, "src");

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
mkdirSync(workDir, { recursive: true });
symlinkSync(path.join(modulesRoot, "node_modules"), path.join(workDir, "node_modules"), "dir");
writeFileSync(path.join(workDir, "package.json"), '{ "type": "module" }\n');
writeFileSync(
  path.join(srcRoot, "__packages.mjs"),
  [
    'export * as reactQuery from "@tanstack/react-query";',
    'export * as zustand from "zustand/vanilla";',
    'export * as zustandMiddleware from "zustand/middleware";',
    'export * as z from "zod";',
  ].join("\n"),
);

const isFile = (file) => existsSync(file) && statSync(file).isFile();

function resolveWithExtensions(base) {
  return [base, `${base}.ts`, path.join(base, "index.ts")].find(isFile);
}

registerHooks({
  resolve(specifier, context, nextResolve) {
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

/** Imports a source file by its path relative to `src/` (for example `lib/query/retry.ts`). */
export function importSource(relativePath) {
  return import(pathToFileURL(path.join(srcRoot, relativePath)).href);
}

/** The libraries under test, resolved exactly like the template sources resolve them. */
export function loadPackages() {
  return importSource("__packages.mjs");
}

/** Builds an `ApiError` through the real module, so the tests exercise the actual classification. */
export async function makeApiErrors() {
  const errors = await importSource("lib/api/errors.ts");
  const { ApiError } = errors;
  return {
    errors,
    http: (status, extra = {}) => new ApiError({ kind: "http", status, ...extra }),
    kind: (kind, extra = {}) => new ApiError({ kind, ...extra }),
  };
}
