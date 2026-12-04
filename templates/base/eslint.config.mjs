// ESLint flat configuration for this application. It is self-contained: every plugin it uses is a
// devDependency of this project, and it never references a monorepo or an unpublished package.
//
// Responsibilities (in order):
//   1. Next.js, React, React Hooks, accessibility, and Core Web Vitals rules (eslint-config-next).
//   2. Type-aware TypeScript rules through typescript-eslint's project service.
//   3. Architecture boundaries (eslint-plugin-boundaries, import/no-cycle, server/client guard) and
//      design system import restrictions (`cn` utility, theme-agnostic UI primitives and layouts).
//   4. Import ordering (eslint-plugin-simple-import-sort).
//   5. Formatting compatibility (eslint-config-prettier, last). Prettier runs as its own tool.
import { createRequire } from "node:module";
import path from "node:path";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";
import boundaries from "eslint-plugin-boundaries";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

const require = createRequire(import.meta.url);
// The TypeScript import resolver that eslint-config-next already registers (same absolute path, so
// the settings below extend its entry instead of adding a second resolver).
const typescriptResolver = createRequire(require.resolve("eslint-config-next")).resolve(
  "eslint-import-resolver-typescript",
);

const sourceFiles = ["**/*.{ts,tsx,mts,cts}"];
const scriptFiles = ["**/*.{js,jsx,mjs,cjs}"];

/**
 * Elements of the architecture documented in docs/architecture/application-architecture.md.
 * Each element is a folder under `src/`; patterns are anchored at the project root.
 */
const elements = [
  { type: "app", pattern: "src/app" },
  { type: "feature", pattern: "src/features/*", capture: ["feature"] },
  { type: "ui", pattern: "src/components/ui" },
  { type: "shared", pattern: "src/components/shared" },
  { type: "layouts", pattern: "src/components/layouts" },
  { type: "services", pattern: "src/services" },
  { type: "stores", pattern: "src/stores" },
  { type: "hooks", pattern: "src/hooks" },
  { type: "providers", pattern: "src/providers" },
  { type: "i18n", pattern: "src/i18n" },
  { type: "lib", pattern: "src/lib" },
  { type: "config", pattern: "src/config" },
  { type: "types", pattern: "src/types" },
  { type: "utils", pattern: "src/utils" },
  { type: "styles", pattern: "src/styles" },
].map((element) => ({ ...element, partialMatch: false }));

/** The only files other layers may import from a feature (its public API). */
const featurePublicEntries = ["index.{ts,tsx}", "server.{ts,tsx}"];

const toElements = (...types) => ({ to: { element: { type: types } } });

const boundaryPolicies = [
  {
    from: { element: { type: "app" } },
    allow: [
      {
        to: { element: { type: "feature", fileInternalPath: featurePublicEntries } },
      },
      toElements(
        "ui",
        "shared",
        "layouts",
        "providers",
        "services",
        "i18n",
        "lib",
        "config",
        "types",
        "utils",
        "styles",
      ),
    ],
  },
  {
    // Application shells: composed by route layouts only (features render inside them).
    from: { element: { type: "layouts" } },
    allow: toElements("ui", "shared", "hooks", "i18n", "lib", "config", "types", "utils"),
  },
  {
    // A feature may import its own internals (same element, not evaluated) and shared layers.
    from: { element: { type: "feature" } },
    allow: toElements(
      "ui",
      "shared",
      "services",
      "stores",
      "hooks",
      "i18n",
      "lib",
      "config",
      "types",
      "utils",
      "styles",
    ),
  },
  {
    from: { element: { type: "shared" } },
    allow: toElements("ui", "hooks", "i18n", "lib", "config", "types", "utils"),
  },
  {
    from: { element: { type: "ui" } },
    allow: toElements("types", "utils"),
  },
  {
    from: { element: { type: ["services", "stores", "hooks", "i18n"] } },
    allow: toElements("lib", "config", "types", "utils"),
  },
  {
    // Composes the provider tree, so it may use the shared layers beneath it.
    from: { element: { type: "providers" } },
    allow: toElements(
      "ui",
      "shared",
      "services",
      "stores",
      "hooks",
      "i18n",
      "lib",
      "config",
      "types",
      "utils",
    ),
  },
  {
    from: { element: { type: "lib" } },
    allow: toElements("config", "types", "utils"),
  },
  {
    from: { element: { type: "utils" } },
    allow: toElements("config", "types"),
  },
  {
    from: { element: { type: "config" } },
    allow: toElements("types", "utils"),
  },
  // Cross-feature imports are never allowed, even through public entry points (a feature's own
  // files are internal dependencies and are not evaluated). To permit a specific public contract,
  // add an explicit `allow` policy for it after this entry (the last matching policy wins).
  {
    from: { element: { type: "feature" } },
    disallow: { to: { element: { type: "feature" } } },
    message:
      "Features must not import other features. Compose them in src/app/, use URL state, or promote a minimal shared contract.",
  },
];

/** `shadcn add` emits `import { cn } from "cn"`; this project keeps its own utility. */
const cnPackageRestriction = {
  name: "cn",
  message:
    'Import cn from "@/utils/cn" (clsx + tailwind-merge). Rewrite the import after `shadcn add` and do not add the "cn" package.',
};

/** Google Fonts are downloaded during `next build`, which then fails without network access. */
const googleFontsRestriction = {
  name: "next/font/google",
  message:
    "Builds must work offline. Add the font files to the project and load them with next/font/local (see README.md, Performance).",
};

/** Shared form and data table code receives data and permissions from features; it never fetches. */
const dataInfrastructureRestrictions = (layer) => [
  {
    group: [
      "@tanstack/react-query",
      "@tanstack/react-query/*",
      "@/lib/query/*",
      "@/lib/api/client",
      "@/lib/api/server",
      "@/lib/api/http-client",
    ],
    message: `${layer} must not fetch or touch the Query cache. The feature runs the query or mutation and passes data, pending state, and callbacks in.`,
  },
  {
    group: [
      "@/lib/auth/*",
      "@/hooks/use-auth",
      "@/hooks/use-rbac",
      "@/providers/auth-provider",
      "@/components/shared/auth/*",
    ],
    message: `${layer} must not read the session or check permissions. The feature decides which actions to render; the server enforces them.`,
  },
  {
    group: ["zustand", "zustand/*", "@/stores/*", "@/lib/state/*"],
    message: `${layer} must not depend on Zustand stores. Keep form values in React Hook Form and table state in props or the URL.`,
  },
];

/** Static detection of server-only imports in files that start with the "use client" directive. */
const serverModuleSource =
  /(?:^server-only$|\.server(?:\.[cm]?[jt]sx?)?$|\/server(?:\/|$|\.[cm]?[jt]sx?$))/;

const noServerImportsInClient = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      serverImport:
        'Client Component imports server-only module "{{ source }}". Pass data through props from a Server Component instead.',
    },
  },
  create(context) {
    let isClientModule = false;

    /** @param {import("estree").Node & { source?: { value?: unknown } | null }} node */
    const check = (node) => {
      const source = node.source?.value;
      if (isClientModule && typeof source === "string" && serverModuleSource.test(source)) {
        context.report({ node, messageId: "serverImport", data: { source } });
      }
    };

    return {
      Program(program) {
        isClientModule = program.body.some(
          (statement) =>
            statement.type === "ExpressionStatement" && statement.directive === "use client",
        );
      },
      ImportDeclaration(node) {
        if (node.importKind !== "type") check(node);
      },
      ExportNamedDeclaration(node) {
        if (node.exportKind !== "type") check(node);
      },
      ExportAllDeclaration(node) {
        if (node.exportKind !== "type") check(node);
      },
      ImportExpression: check,
    };
  },
};

export default defineConfig([
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "next-env.d.ts",
  ]),

  // 1. Next.js, React, React Hooks, jsx-a11y (subset), and Core Web Vitals.
  ...nextVitals,
  ...nextTypescript,

  // 2. Type-aware TypeScript rules (typescript-eslint project service, no hand-written project list).
  {
    files: sourceFiles,
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "after-used",
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
      "@typescript-eslint/use-unknown-in-catch-callback-variable": "error",
      // Justified exception: Next.js requires route handlers, Server Actions, and async Server
      // Components to be `async` even when they do not await. TypeScript already checks the types.
      "@typescript-eslint/require-await": "off",
    },
  },

  // Plain JavaScript and config files are outside tsconfig.json: skip rules that need type information.
  {
    files: scriptFiles,
    extends: [tseslint.configs.disableTypeChecked],
  },

  // Hooks and accessibility violations are bugs, not suggestions.
  {
    files: [...sourceFiles, ...scriptFiles],
    rules: {
      "react-hooks/exhaustive-deps": "error",
      "jsx-a11y/alt-text": ["error", { elements: ["img"], img: ["Image"] }],
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-proptypes": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/role-supports-aria-props": "error",
      "import/no-anonymous-default-export": "error",
    },
  },

  // 3. Architecture boundaries (see docs/architecture/application-architecture.md, section 3).
  {
    files: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    plugins: {
      boundaries,
      local: { rules: { "no-server-imports-in-client": noServerImportsInClient } },
    },
    settings: {
      // Anchor element patterns to this project, not to the directory ESLint was started from
      // (editors and parent workspaces run ESLint from other working directories).
      "boundaries/root-path": import.meta.dirname,
      "boundaries/elements": elements,
      // Resolve the `@/*` alias from this project's tsconfig.json regardless of the working
      // directory; otherwise aliased imports stay unresolved and are silently not checked.
      "import/resolver": {
        [typescriptResolver]: {
          alwaysTryTypes: true,
          project: path.join(import.meta.dirname, "tsconfig.json"),
        },
      },
    },
    rules: {
      "boundaries/dependencies": ["error", { default: "disallow", policies: boundaryPolicies }],
      // Circular imports cause initialization-order bugs. `import type` cycles are erased at compile
      // time and are ignored by the rule.
      "import/no-cycle": "error",
      "local/no-server-imports-in-client": "error",
    },
  },

  // Design system: one class-name utility, and UI primitives that work without the theme module.
  // Fonts: offline-reproducible builds (no font downloads at build time).
  {
    files: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    rules: {
      "no-restricted-imports": ["error", { paths: [cnPackageRestriction, googleFontsRestriction] }],
    },
  },
  {
    files: ["src/components/ui/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            cnPackageRestriction,
            {
              name: "next-themes",
              message:
                "UI primitives must not depend on the theme module. Style with semantic tokens (they follow the active theme) or accept a prop.",
            },
          ],
        },
      ],
    },
  },
  {
    // Layouts work without the theme or auth modules: slots and filtered nav data are passed in.
    files: ["src/components/layouts/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            cnPackageRestriction,
            {
              name: "next-themes",
              message:
                "Layouts must not depend on the theme module. Accept the theme switcher through a slot prop.",
            },
            {
              name: "@/components/shared/theme-switcher",
              message:
                "Layouts must not depend on the theme module. Accept the theme switcher through a slot prop.",
            },
          ],
          patterns: [
            {
              group: [
                "@/lib/auth/*",
                "@/hooks/use-auth",
                "@/hooks/use-rbac",
                "@/providers/auth-provider",
              ],
              message:
                "Layouts must remain decoupled from the authentication module. Filter navigation and pass UserMenu through layout props.",
            },
          ],
        },
      ],
    },
  },

  // HTTP client: the core and the browser entry point stay environment-neutral. They must not
  // depend on React, Next.js, a state library, or server-only modules (only `server.ts` may).
  {
    files: ["src/lib/api/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    ignores: ["src/lib/api/server.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            {
              group: [
                "react",
                "react/*",
                "react-dom",
                "react-dom/*",
                "next",
                "next/*",
                "@tanstack/*",
                "zustand",
                "zustand/*",
              ],
              message:
                "The HTTP client must not depend on React, Next.js, or state libraries. Keep it environment-neutral.",
            },
            {
              group: [
                "server-only",
                "@/config/env.server",
                "@/lib/api/server",
                "./server",
                "./server.*",
              ],
              message:
                "Only src/lib/api/server.ts may use server-only modules. The core and the browser entry point must stay importable from Client Components.",
            },
          ],
        },
      ],
    },
  },

  // State management: server state lives in TanStack Query and client state in Zustand stores. A
  // store never reads or writes the Query cache or calls the API (it would duplicate server
  // state), and the query layer never depends on a store.
  {
    files: [
      "src/stores/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
      "src/features/*/stores/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
      "src/lib/state/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            {
              group: ["@tanstack/*", "@/lib/query/*", "@/lib/api/*"],
              message:
                "Zustand stores hold client state only. Server data belongs to TanStack Query: read it with a query hook and keep only ids or UI flags in the store.",
            },
            {
              group: [
                "@/lib/auth/*",
                "@/hooks/use-auth",
                "@/hooks/use-rbac",
                "@/providers/auth-provider",
              ],
              message:
                "Zustand stores must never hold tokens or duplicate authentication state. Read public session state through useAuth().",
            },
          ],
        },
      ],
    },
  },
  // Authentication: non-server files in `src/lib/auth/` must remain safe to import from Client
  // Components (no `server-only`, `node:*`, `next/headers`, `env.server`, or `auth/server/*`).
  {
    files: ["src/lib/auth/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    ignores: ["src/lib/auth/server/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            {
              group: [
                "server-only",
                "node:*",
                "next/headers",
                "next/server",
                "@/config/env.server",
                "@/lib/api/server",
                "@/lib/query/server",
                "@/lib/auth/server/*",
                "./server/*",
                "**/server/*",
              ],
              message:
                "Only modules inside src/lib/auth/server/ may import server-only APIs, Node built-ins, or server environment variables.",
            },
            {
              group: ["zustand", "zustand/*", "@/stores/*", "@/lib/state/*"],
              message: "The authentication layer must not depend on Zustand stores.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/lib/query/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            {
              group: ["zustand", "zustand/*", "@/stores/*", "@/lib/state/*"],
              message:
                "The query layer holds server state only. It must not depend on Zustand or on client stores.",
            },
          ],
        },
      ],
    },
  },

  // SEO: pure, locale-agnostic helpers. src/i18n/ composes them with translations and locale
  // routing; only `*.server.ts` files may read server configuration.
  {
    files: ["src/lib/seo/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    ignores: ["src/lib/seo/**/*.server.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            {
              group: [
                "server-only",
                "next/headers",
                "next/server",
                "@/config/env.server",
                "./*.server",
                "./*.server.*",
              ],
              message:
                "Only src/lib/seo/*.server.ts may read server configuration. The other SEO helpers must stay pure and importable anywhere.",
            },
            {
              group: ["next-intl", "next-intl/*", "use-intl", "use-intl/*"],
              message:
                "SEO helpers are locale-agnostic. Compose localized metadata in src/i18n/seo.server.ts.",
            },
          ],
        },
      ],
    },
  },

  // Forms and data tables: domain-independent infrastructure that features feed. They never fetch,
  // read the session, or depend on each other; queries, mutations, and permission checks stay in
  // the feature that renders them.
  {
    files: [
      "src/components/shared/forms/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
      "src/lib/forms/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            ...dataInfrastructureRestrictions("Form infrastructure"),
            {
              group: ["@/components/shared/data-table/*", "@/lib/data-table/*"],
              message: "Form infrastructure must not depend on the data table infrastructure.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/components/shared/data-table/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
      "src/lib/data-table/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [cnPackageRestriction],
          patterns: [
            ...dataInfrastructureRestrictions("Data table infrastructure"),
            {
              group: ["@/components/shared/forms/*", "@/lib/forms/*"],
              message: "Data table infrastructure must not depend on the form infrastructure.",
            },
          ],
        },
      ],
    },
  },

  // Security: no string-to-code execution, no raw HTML sinks, no `javascript:` URLs, and no secrets
  // in public environment variables. React escapes everything else it renders.
  {
    files: ["src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    rules: {
      "no-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "react/jsx-no-script-url": "error",
      "react/jsx-no-target-blank": "error",
      "react/no-danger": "error",
      "no-restricted-properties": [
        "error",
        ...["innerHTML", "outerHTML", "insertAdjacentHTML"].map((property) => ({
          property,
          message:
            "Raw HTML sinks bypass React's escaping. Render JSX, or sanitize untrusted HTML with an audited sanitizer (see docs/guides/security-standards.md).",
        })),
        ...["write", "writeln"].map((property) => ({
          object: "document",
          property,
          message: "document.write bypasses React's escaping and blocks parsing.",
        })),
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[object.object.name='process'][object.property.name='env'][property.name=/^NEXT_PUBLIC_.*(SECRET|TOKEN|PASSWORD|PRIVATE|CREDENTIAL)/]",
          message:
            "NEXT_PUBLIC_ variables are inlined into client JavaScript. Keep secrets in server-only variables (src/config/env.server.ts).",
        },
      ],
    },
  },
  // The one reviewed raw HTML sink: JSON-LD serialized by `serializeJsonLd`, which escapes `<`.
  {
    files: ["src/components/shared/json-ld.tsx"],
    rules: { "react/no-danger": "off" },
  },

  // Test harness and specs may reach across layers; production boundaries still apply elsewhere.
  {
    files: ["**/*.{test,spec}.{ts,tsx}", "src/test/**/*.{ts,tsx}", "e2e/**/*.{ts,tsx}"],
    rules: {
      "boundaries/dependencies": "off",
      "local/no-server-imports-in-client": "off",
    },
  },

  // 4. Import ordering. Side-effect imports first (their order is preserved), then Node.js built-ins,
  // external packages, the `@/` alias, relative imports, and finally stylesheets.
  {
    files: [...sourceFiles, ...scriptFiles],
    plugins: { "simple-import-sort": simpleImportSort },
    rules: {
      "simple-import-sort/imports": [
        "error",
        {
          groups: [
            ["^\\u0000(?!.*\\.s?css$)"],
            ["^node:"],
            ["^@?\\w"],
            ["^@/"],
            ["^\\."],
            ["^.+\\.s?css$"],
          ],
        },
      ],
      "simple-import-sort/exports": "error",
    },
  },

  // 5. Formatting compatibility. Must stay last.
  prettier,
]);
