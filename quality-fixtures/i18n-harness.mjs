// Shared setup for the i18n and SEO tests (i18n-*.test.mjs, seo-*.test.mjs).
//
// Builds on `state-harness.mjs` (template sources loaded through Node.js type stripping) and adds
// what the locale and SEO modules need in plain Node.js:
//   - `server-only` resolves to an empty module, as it does inside React Server Components;
//   - `next/server`, `next/navigation`, and friends resolve to their `.js` files (the `next` package
//     has no export map, so Node.js needs the extension a bundler would add);
//   - the real next-intl and Next.js request primitives, resolved like the template resolves them.
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { importSource, srcRoot, templateRoot } from "./state-harness.mjs";

export { hasOverlay, importSource, overlayRoot, templateRoot } from "./state-harness.mjs";

const NEXT_SUBPATH = /^next\/(?:server|navigation|headers|og|link|image)$/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true };
    }
    if (NEXT_SUBPATH.test(specifier)) return nextResolve(`${specifier}.js`, context);
    return nextResolve(specifier, context);
  },
});

writeFileSync(
  path.join(srcRoot, "__i18n-packages.mjs"),
  [
    'export * as nextIntl from "next-intl";',
    'export * as nextServer from "next/server";',
    'export * as z from "zod";',
  ].join("\n"),
);

/** next-intl (`createTranslator`, `createFormatter`), `next/server`, and Zod. */
export function loadI18nPackages() {
  return import(pathToFileURL(path.join(srcRoot, "__i18n-packages.mjs")).href);
}

/** Every catalog of the template for one locale, keyed by namespace (like `loadMessages`). */
export async function loadCatalogs(locale) {
  const { namespaces } = await importSource("i18n/messages.ts");
  return Object.fromEntries(
    namespaces.map((namespace) => [
      namespace,
      JSON.parse(
        readFileSync(path.join(templateRoot, "messages", locale, `${namespace}.json`), "utf8"),
      ),
    ]),
  );
}
