// Shared setup for the observability tests (monitoring-*.test.mjs).
//
// Builds on `performance-harness.mjs` (server-only stub, template type-stripping imports) and adds
// Next.js subpath remapping so `lib/errors/server.ts` can load `next/navigation` under Node.js.
import { registerHooks } from "node:module";

export {
  hasOverlay,
  importSource,
  loadPackages,
  modulesRoot,
  overlayRoot,
  templateRoot,
} from "./performance-harness.mjs";
export { srcRoot } from "./state-harness.mjs";

const NEXT_SUBPATH = /^next\/(?:server|navigation|headers|og|link|image|cache|web-vitals)$/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (NEXT_SUBPATH.test(specifier)) return nextResolve(`${specifier}.js`, context);
    return nextResolve(specifier, context);
  },
});
