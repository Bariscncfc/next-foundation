// Structural guarantees of the state management layer that must hold without running the app:
//   - no QueryClient or Zustand store lives at module level on the server;
//   - the server QueryClient is request-scoped and guarded by `server-only`;
//   - the Devtools are loaded in development only, and the root layout stays a Server Component;
//   - the HTTP clients do not retry on their own (TanStack Query owns retries);
//   - state libraries do not leak into each other, and no competing library is installed;
//   - the example feature exists only in the playground overlay.
// ESLint fixtures (cases/template) cover the import rules; the production build covers bundling.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { hasOverlay, overlayRoot, templateRoot } from "./state-harness.mjs";

const read = (root, ...segments) => readFileSync(path.join(root, ...segments), "utf8");
const readTemplate = (...segments) => read(templateRoot, ...segments);

function sourcesIn(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => {
      const relative = path.relative(directory, file);
      // Application specs and the Vitest harness may wrap providers; production code may not.
      return (
        !/(^|[\\/])test([\\/]|$)/.test(relative) &&
        !/\.(test|spec)\.(ts|tsx)$/.test(path.basename(file))
      );
    });
}

function importsOf(source) {
  const pattern = /^(?:import|export)\s+(?:type\s+)?(?:[^"'`;]*?\s+from\s+)?["']([^"']+)["']/gm;
  return [...source.matchAll(pattern)].map(([, specifier]) => specifier);
}

const templateSources = sourcesIn(path.join(templateRoot, "src"));
const overlaySources = hasOverlay ? sourcesIn(path.join(overlayRoot, "src")) : [];
const allSources = [...templateSources, ...overlaySources];
const rel = (file) => path.relative(path.dirname(path.dirname(file)), file);

describe("no module-level mutable state on the server", () => {
  test("no QueryClient is created at module level", () => {
    for (const file of allSources) {
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /^(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:new\s+QueryClient|createQueryClient)\s*\(/m,
        `${rel(file)} creates a QueryClient at module level`,
      );
    }
  });

  test("no Zustand store is created at module level in the template", () => {
    for (const file of templateSources) {
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /^(?:export\s+)?(?:const|let)\s+\w+\s*=\s*(?:create|createStore)(?:<[^>]*>)?\s*\(/m,
        `${rel(file)} creates a store at module level`,
      );
    }
  });

  test("the browser QueryClient is a singleton only outside the server", () => {
    const source = readTemplate("src/lib/query/query-client.ts");
    assert.match(source, /environmentManager\.isServer\(\)/);
    assert.match(source, /browserQueryClient = createQueryClient\(/);
    const serverBranch = source.slice(source.indexOf("export function getQueryClient"));
    assert.ok(
      serverBranch.indexOf("isServer()") < serverBranch.indexOf("browserQueryClient"),
      "the server check must come before the singleton",
    );
  });

  test("the server QueryClient is request-scoped through React cache()", () => {
    const source = readTemplate("src/lib/query/server.ts");
    assert.match(source, /^import "server-only";/m);
    assert.match(
      source,
      /export const getServerQueryClient = cache\(\s*\(\)\s*=>\s*createQueryClient\(\)\s*\)/,
    );
  });

  test("server-only is applied to the server QueryClient only, never imported by client code", () => {
    for (const file of allSources) {
      const source = readFileSync(file, "utf8");
      if (!/^["']use client["']/.test(source)) continue;
      for (const specifier of importsOf(source)) {
        assert.ok(
          !/(^|\/)query\/server$/.test(specifier) && !specifier.endsWith("people/server"),
          `${rel(file)} (client) imports ${specifier}`,
        );
      }
    }
  });
});

describe("provider and layout", () => {
  const provider = readTemplate("src/providers/query-provider.tsx");

  test("the provider is a Client Component and the only place that renders QueryClientProvider", () => {
    assert.match(provider, /^["']use client["']/);
    for (const file of templateSources) {
      if (file.endsWith(path.join("providers", "query-provider.tsx"))) continue;
      assert.doesNotMatch(readFileSync(file, "utf8"), /<QueryClientProvider\b/, rel(file));
    }
  });

  test("the Devtools are lazy and development-only, never statically imported", () => {
    assert.match(provider, /process\.env\.NODE_ENV === "development"/);
    assert.match(provider, /lazy\(\(\) => import\("\.\/query-devtools"\)/);
    assert.doesNotMatch(provider, /from ["']@tanstack\/react-query-devtools["']/);
    assert.doesNotMatch(provider, /from ["']\.\/query-devtools["']/);
    for (const file of templateSources) {
      if (file.endsWith("query-devtools.tsx")) continue;
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /react-query-devtools/,
        `${rel(file)} references the Devtools`,
      );
    }
  });

  test("the root layout stays a Server Component and renders each provider once", () => {
    const layout = readTemplate("src/app/[locale]/layout.tsx");
    const providers = readTemplate("src/providers/app-providers.tsx");
    assert.doesNotMatch(layout, /^["']use client["']/m);
    assert.match(layout, /<AppProviders\b/);
    for (const tag of ["ThemeProvider", "QueryProvider", "TooltipProvider", "Toaster"]) {
      assert.equal(providers.match(new RegExp(`<${tag}\\b`, "g"))?.length, 1, `<${tag}> count`);
    }
    assert.doesNotMatch(layout, /AuthProvider|SessionProvider/);
    assert.doesNotMatch(providers, /AuthProvider|SessionProvider/);
  });

  test("the QueryClient layer is not coupled to the UI", () => {
    for (const name of ["query-client.ts", "retry.ts", "errors.ts", "server.ts"]) {
      for (const specifier of importsOf(readTemplate("src/lib/query", name))) {
        // server.ts needs React's request-scoped `cache` and nothing else from the UI layer.
        const allowed = name === "server.ts" && specifier === "react";
        assert.ok(
          allowed ||
            !/^(sonner|react|react-dom|next\/navigation|@\/components|@\/features)/.test(specifier),
          `${name} imports ${specifier}`,
        );
      }
    }
  });
});

describe("retry ownership", () => {
  test("the HTTP entry points leave retries off, so Query never retries on top of a retry", () => {
    for (const name of ["client.ts", "server.ts"]) {
      assert.doesNotMatch(
        readTemplate("src/lib/api", name),
        /\bretry\b/i,
        `${name} configures retry`,
      );
    }
  });

  test("the QueryClient reuses the API error module instead of redefining error kinds", () => {
    const source = readTemplate("src/lib/query/retry.ts");
    assert.match(source, /from "\.\.\/api\/errors\.ts"/);
  });
});

describe("state libraries stay separate", () => {
  test("lib/query does not import Zustand; stores and lib/state do not import Query or the API layer", () => {
    for (const file of sourcesIn(path.join(templateRoot, "src/lib/query"))) {
      for (const specifier of importsOf(readFileSync(file, "utf8"))) {
        assert.doesNotMatch(specifier, /^zustand/, `${rel(file)} imports ${specifier}`);
      }
    }
    const storeDirs = [path.join(templateRoot, "src/lib/state")];
    const storeFiles = [
      ...storeDirs.flatMap(sourcesIn),
      ...allSources.filter(
        (file) => /[\\/](stores)[\\/]/.test(file) || /\.store\.tsx?$/.test(file),
      ),
    ];
    for (const file of storeFiles) {
      for (const specifier of importsOf(readFileSync(file, "utf8"))) {
        assert.doesNotMatch(specifier, /^@tanstack\//, `${rel(file)} imports ${specifier}`);
        assert.doesNotMatch(
          specifier,
          /^@\/lib\/(api|query)\b/,
          `${rel(file)} imports ${specifier}`,
        );
      }
    }
  });

  test("persistence and URL helpers have no dependency on a data-fetching library", () => {
    for (const file of ["src/lib/state/safe-storage.ts", "src/utils/search-params.ts"]) {
      for (const specifier of importsOf(readTemplate(file))) {
        assert.doesNotMatch(
          specifier,
          /^(@tanstack|zustand\/(?!middleware))/,
          `${file}: ${specifier}`,
        );
      }
    }
  });

  test("TanStack Query and Zustand are the only state libraries", () => {
    const pkg = JSON.parse(readTemplate("package.json"));
    const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of ["@tanstack/react-query", "@tanstack/react-query-devtools", "zustand"]) {
      assert.ok(dependencies[name], `${name} is installed`);
    }
    const competing =
      /^(redux|react-redux|@reduxjs\/toolkit|mobx|mobx-react|jotai|recoil|valtio|swr|xstate|nuqs)$/;
    assert.deepEqual(
      Object.keys(dependencies).filter((name) => competing.test(name)),
      [],
    );
  });

  test("the Devtools are a development dependency of no runtime path", () => {
    const pkg = JSON.parse(readTemplate("package.json"));
    assert.ok(pkg.dependencies["@tanstack/react-query"]);
    assert.ok(
      pkg.dependencies["@tanstack/react-query-devtools"] ||
        pkg.devDependencies?.["@tanstack/react-query-devtools"],
    );
  });
});

describe("shared building blocks stay generic", () => {
  test("there is no global query-key file or global store in the template", () => {
    const names = templateSources.map((file) => path.basename(file));
    assert.ok(!names.some((name) => /^(query-keys|keys)\.tsx?$/.test(name)));
    assert.ok(!names.some((name) => /^(root|app|global)[-.]?store\.tsx?$/.test(name)));
    assert.ok(
      !existsSync(path.join(templateRoot, "src/features")),
      "the template ships no features",
    );
  });

  test("the example feature never ships in the template", () => {
    assert.ok(!existsSync(path.join(templateRoot, "src/features/people")));
    assert.ok(!existsSync(path.join(templateRoot, "src/stores/density.store.ts")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/api/playground/people")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/showcase/state")));
    assert.ok(!existsSync(path.join(templateRoot, "src/app/[locale]/showcase/state")));
    for (const file of templateSources) {
      assert.doesNotMatch(readFileSync(file, "utf8"), /features\/people/, rel(file));
    }
  });
});

describe("example feature wiring", { skip: !hasOverlay }, () => {
  const feature = path.join(overlayRoot, "src/features/people");
  const readFeature = (...segments) => read(feature, ...segments);

  test("server prefetching is isolated in a server-only module outside the public entry point", () => {
    assert.match(readFeature("server.ts"), /^import "server-only";/m);
    assert.doesNotMatch(readFeature("index.ts"), /server/);
    assert.match(readFeature("api/people.server.ts"), /^import "server-only";/m);
  });

  test("query and mutation definitions import no server-only module and no component", () => {
    for (const name of [
      "people.queries.ts",
      "people.mutations.ts",
      "people.keys.ts",
      "people.api.ts",
    ]) {
      for (const specifier of importsOf(readFeature("api", name))) {
        assert.doesNotMatch(
          specifier,
          /server|\.tsx?$|components|\/lib\/api\/(server|client)$/,
          `${name}: ${specifier}`,
        );
      }
    }
  });

  test("browser bindings use clientApi and server bindings use serverApi", () => {
    assert.match(readFeature("api/people.client.ts"), /@\/lib\/api\/client/);
    assert.doesNotMatch(readFeature("api/people.client.ts"), /@\/lib\/api\/server/);
    assert.match(readFeature("api/people.server.ts"), /@\/lib\/api\/server/);
  });

  test("components that use hooks are Client Components, and the page is a Server Component", () => {
    for (const file of sourcesIn(path.join(feature, "components"))) {
      assert.match(readFileSync(file, "utf8"), /^["']use client["']/, rel(file));
    }
    const page = read(overlayRoot, "src/app/[locale]/showcase/state/page.tsx");
    assert.doesNotMatch(page, /^["']use client["']/m);
    assert.match(page, /getServerQueryClient\(\)/);
    assert.match(page, /<HydrationBoundary state=\{dehydrate\(queryClient\)\}>/);
  });

  test("mutations never show notifications and queries never navigate", () => {
    for (const name of ["people.mutations.ts", "people.queries.ts"]) {
      const source = readFeature("api", name);
      assert.doesNotMatch(source, /sonner|toast\(|router\.|redirect\(/, name);
    }
  });

  test("a mutation does no blanket invalidation of the whole feature on create or remove", () => {
    const source = readFeature("api/people.mutations.ts");
    assert.equal(source.match(/invalidateQueries\(\{ queryKey: peopleKeys\.all/g), null);
  });

  test("the persisted store is documented and partialized, and the theme is left to next-themes", () => {
    const source = read(overlayRoot, "src/stores/density.store.ts");
    for (const required of ["partialize", "version:", "migrate", "skipHydration", "merge:"]) {
      assert.ok(source.includes(required), `density store lacks ${required}`);
    }
    assert.doesNotMatch(source, /theme/i);
  });
});
