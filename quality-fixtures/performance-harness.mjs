// Shared setup for the performance and caching tests (performance-*.test.mjs).
//
// Builds on `state-harness.mjs` (template sources loaded through Node.js type stripping) and adds:
//   - `server-only` resolves to an empty module, as it does inside React Server Components;
//   - `next/cache` resolves to a recorder, so revalidation helpers can be checked without a Next.js
//     request context (the real functions throw outside one);
//   - Next.js's own defaults, to keep the cache lifetimes aligned with `cacheLife`.
import { writeFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { modulesRoot, srcRoot } from "./state-harness.mjs";

export {
  hasOverlay,
  importSource,
  loadPackages,
  modulesRoot,
  overlayRoot,
  templateRoot,
} from "./state-harness.mjs";

const nextCacheStub = path.join(srcRoot, "__next-cache-stub.mjs");
writeFileSync(
  nextCacheStub,
  [
    "export const calls = [];",
    'export function revalidateTag(...args) { calls.push(["revalidateTag", ...args]); }',
    'export function updateTag(...args) { calls.push(["updateTag", ...args]); }',
    'export function revalidatePath(...args) { calls.push(["revalidatePath", ...args]); }',
  ].join("\n"),
);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true };
    }
    if (specifier === "next/cache") {
      return { url: pathToFileURL(nextCacheStub).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

/** Calls recorded by the `next/cache` stub, as `[name, ...args]`. Clear with `length = 0`. */
export const { calls: nextCacheCalls } = await import(pathToFileURL(nextCacheStub).href);

/** `revalidate` seconds of Next.js's built-in `cacheLife` profiles, from the installed version. */
export function loadNextCacheLifeDefaults() {
  // Resolved from the template/playground package (modulesRoot), not the monorepo root.
  const require = createRequire(path.join(modulesRoot, "package.json"));
  // eslint-disable-next-line import/no-extraneous-dependencies -- next is declared under modulesRoot
  const { defaultConfig } = require("next/dist/server/config-shared.js");
  return Object.fromEntries(
    Object.entries(defaultConfig.cacheLife).map(([name, profile]) => [name, profile.revalidate]),
  );
}
