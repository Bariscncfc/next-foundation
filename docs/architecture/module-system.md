# Modular Template Architecture

> **Status:** P16–P21 implemented — Zod `ModuleManifest` validation, dependency catalog, deterministic DAG/cycle/conflict resolution, thin file staging, declarative profiles, canonical `composeProject`, and incremental `planModuleAdd` / `applyModuleAdd` (managed-file SHA protection + snapshot rollback) live in `@next-foundation/generator-core`. Seventeen `modules/*/module.json` packages are extracted; Storybook and OpenAPI are non-selectable stubs. Greenfield create is P19–P20; day-2 `next-foundation-cli add` is P21 (`generate` / `doctor` remain P22).

## 1. Canonical Base + Composable Modules

Next Foundation uses **one canonical base template** (`templates/base`) paired with **composable, declarative modules** (`modules/<id>`), as recorded in [ADR-0002](../adr/0002-single-base-template-and-composable-modules.md).

- **We do NOT maintain separate full Next.js templates per profile.** Duplicating Next.js applications for `minimal`, `enterprise`, `saas`, and `public-web` causes configuration drift, multiplies upgrade maintenance, and prevents day-2 installation (`next-foundation-cli add <module>`).
- **Unified Engine:** Both initial project creation (`create-next-foundation`) and post-creation module installation (`next-foundation-cli add`) execute the exact same module manifest contract and lifecycle pipeline.

---

## 2. Initial Module Candidates

All 17 planned modules, their responsibilities, and module-to-module dependencies:

| Module ID | Responsibility | Required Modules | Optional / Synergistic Integration |
| :--- | :--- | :--- | :--- |
| `ui` | `shadcn/ui` primitives, `lucide-react`, `sonner` toast primitive, `cn()` utility, design tokens | — | `theme`, `forms`, `data-table`, `layouts` |
| `theme` | `next-themes` provider, light/dark/system mode toggle, CSS variable dark theme tokens | `ui` | `layouts` |
| `layouts` | App shells (dashboard sidebar/topbar shell, marketing header/footer shell, auth card layout), responsive navigation | `ui` | `theme`, `auth`, `rbac`, `i18n` |
| `api` | Native `fetch` typed HTTP client (`createHttpClient`, `serverApi` / `clientApi`), operation timeout/AbortController, opt-in safe retry, hooks, normalized `ApiError`, pagination types, optional `API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL` | — | `auth`, `openapi`, `query`, `monitoring` (hook overwrite) |
| `auth` | Backend-independent authentication adapter contract, session reader, protected route helpers, sign-in/out UI scaffolds | `ui`, `api` | `layouts`, `query`, `rbac` |
| `rbac` | Role & permission evaluation helpers (`hasPermission`, `requirePermission`), server guard utilities, client RBAC hooks/guards | `auth` | `layouts` |
| `query` | TanStack Query v5 `QueryClient` factory, SSR hydration boundary helpers, client `QueryProvider`, Devtools (dev only) | `api` | `auth`, `data-table` |
| `zustand` | Scoped Zustand store pattern (`createStore` + context/SSR-safe hooks) and sample UI store | — | — |
| `forms` | React Hook Form + `@hookform/resolvers` + Zod accessible form primitives, field error wiring, server error mapping | `ui` | `api`, `i18n` |
| `data-table` | `@tanstack/react-table` server/client paginated, sortable, filterable accessible table primitives + URL search-param sync | `ui` | `query` |
| `i18n` | `next-intl` configuration, locale routing/request setup, message catalogs (`en`/`tr`), typed translation helpers | — | `seo`, `layouts`, `forms`, `ui`, `monitoring` |
| `seo` | Metadata builder utilities, dynamic `sitemap.ts`, `robots.ts`, canonical/hreflang helpers, JSON-LD structured data helpers | — | `i18n` |
| `testing` | Vitest + React Testing Library + Playwright + MSW setup, test utilities (`renderWithProviders`), sample unit/E2E specs | — | `api`, `auth`, `query`, `i18n` |
| `storybook` | *(P16 stub)* Storybook Next.js configuration planned; no files yet | `ui` | `theme`, `testing` |
| `openapi` | *(P16 stub)* OpenAPI TypeScript codegen planned; no files yet | `api` | `query` |
| `monitoring` | Next.js `instrumentation.ts` with OpenTelemetry setup, structured server logger, optional Sentry adapter, API metric hooks | `api` | `docker` |
| `docker` | Multi-stage production `Dockerfile` (Next.js `output: "standalone"`), `.dockerignore`, `docker-compose.yml` sample, `/api/health` route | — | `monitoring` |

### `ui` and `theme` boundaries (implemented in P4)

P4 builds both candidates inside `templates/base`; P16 extracts them into `modules/`. Current boundary ([Design System Guide §11](../guides/design-system.md#11-module-boundaries)):

- **`ui` files:** `components.json`, `src/components/ui/*`, `src/utils/cn.ts`, the semantic tokens in `src/styles/globals.css`, and the root `Toaster` and `TooltipProvider` in `src/app/layout.tsx`. **Dependencies:** `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `sonner`; dev: `shadcn` (stylesheet import and CLI), `tw-animate-css`.
- **`theme` files:** `src/providers/theme-provider.tsx`, `src/components/shared/theme-switcher.tsx`, the `.dark` token block, and `<html suppressHydrationWarning>` in the root layout. **Dependency:** `next-themes`. **Provider:** `ThemeProvider` wraps the app inside `<body>`; the toaster sits outside it.
- **Isolation (verified):** primitives never import `next-themes` (ESLint rule); removing the `theme` files and dependency from a standalone copy still lints, type-checks, and builds.
- **Contract for other modules:** style only with the semantic tokens; do not add a second toaster, theme provider, or `cn` helper.

### `layouts` boundary (implemented in P5)

P5 builds the candidate inside `templates/base` ([Layouts Guide §13](../guides/layouts.md#13-module-boundaries-and-known-issues), [ADR-0015](../adr/0015-layout-shells-and-shared-components.md)):

- **Files:** `src/components/layouts/*`, `src/components/shared/{content,feedback,navigation}/*`, `src/components/shared/confirm-dialog.tsx`, `src/types/navigation.ts`, `src/utils/navigation.ts`, `src/components/ui/{sidebar,collapsible,breadcrumb}.tsx`, and the `--sidebar*` tokens. The P2 `error.tsx` and `global-error.tsx` boundaries use its `ErrorState`, and segment `loading.tsx` files use `LoadingState` (P10 removed the root `loading.tsx`). **Dependencies:** none beyond `ui`.
- **Requires `ui`;** `theme` is optional and enters only through slot props (lint forbids `next-themes` and the theme switcher in layouts). `auth` and `rbac` (P8) plug in through the `userMenu` slot and `filterNavGroups`; navigation filtering is presentation, never authorization.
- **Import boundary:** `src/components/layouts` is a separate element that only `src/app` may import; features and shared components cannot import it (fixture-verified).
- **Profiles:** the base template has no routes using the layouts, so `minimal` can omit them; `enterprise`, `saas`, and `public-web` profiles compose them in their route layouts.

---

## 3. Declarative Module Manifest Contract

Modules **must** declare their behavior via a static manifest (`modules/<id>/module.json`) validated by Zod rather than executing arbitrary imperative shell or JavaScript install scripts. This guarantees inspectability, deterministic dry-runs, static conflict detection, and safe rollbacks.

### Proposed Manifest Schema Specification

```ts
export interface ModuleManifest {
  /** Unique kebab-case identifier (e.g., "auth", "query", "docker") */
  id: string;

  /** Semantic version of the module contract, aligned with release versions */
  version: string;

  /** Human-readable name and concise summary for CLI prompts and docs */
  name: string;
  description: string;

  /** Modules that MUST be installed before or alongside this module */
  requires: string[];

  /** Modules that CANNOT coexist with this module */
  conflicts: string[];

  /** Optional modules that unlock conditional integration templates when both are present */
  enhances?: string[];

  /** Runtime npm dependencies (name -> exact/caret semver range locked per CLI release) */
  dependencies: Record<string, string>;

  /** Development npm dependencies */
  devDependencies: Record<string, string>;

  /** Compatibility constraints verified before planning */
  compatibility: {
    foundationVersion: string;       // e.g., "^0.4.0"
    nextjs: string;                  // e.g., "^16.0.0"
    node: string;                    // e.g., ">=20.11.0"
  };

  /** Declarative file copy/template operations (relative to target project root) */
  files: Array<{
    source: string;                  // Path inside module's `files/` directory
    target: string;                  // Normalized POSIX relative path inside user project
    condition?: string;              // Optional presence expression: "has:i18n" or "has:seo+theme"
    overwritePolicy: "error" | "prompt" | "skip-if-identical";
  }>;

  /** Structured, deterministic mutations to well-known project configuration points */
  configOperations: Array<
    | { type: "package-json-scripts"; scripts: Record<string, string> }
    | { type: "next-config"; patchId: string; options: Record<string, unknown> }
    | { type: "provider-wrap"; providerName: string; importPath: string; order: number }
    | { type: "css-import" | "css-tokens"; source: string }
    | { type: "gitignore-append"; entries: string[] }
  >;

  /** Environment variable schema entries appended to `src/config/env.{server,client}.ts` and `.env.example` */
  envVars: Array<{
    key: string;
    scope: "server" | "client";      // "client" requires `NEXT_PUBLIC_` prefix
    zodExpression: string;           // e.g., "z.url()" or "z.enum(['development', 'test', 'production'])"
    exampleValue: string;
    description: string;
    required: boolean;
  }>;

  /** Post-installation verification checks used by installer and `next-foundation-cli doctor` */
  validation: {
    requiredFiles: string[];
    requiredPackages: string[];
    typecheck: boolean;
  };
}
```

### Why Structured `configOperations` Instead of Regex String Hacking?

Shared wiring points—specifically `package.json`, `.env.example`, `src/config/env.{server,client}.ts`, `next.config.ts`, and `src/providers/app-providers.tsx`—are touched by multiple modules. Instead of fragile regex replacements:

- JSON files (`package.json`, `tsconfig.json`, `next-foundation.json`) use deterministic key-sorted JSON merging.
- Provider composition (`src/providers/app-providers.tsx`) and environment validation (`src/config/env.{server,client}.ts`) are synthesized from structured registries ordered by explicit `order` priorities (e.g., `i18n` → `theme` → `query` → `auth`), guaranteeing identical output regardless of the order in which modules were requested.

---

## 4. Module Lifecycle (9 Stages)

Every execution of `create-next-foundation` or `next-foundation-cli add` runs through nine sequential stages:

1. **Discovery**
   - Load versioned manifests from the bundled `modules/` catalog and read the target project's `next-foundation.json` (if running inside an existing project).
2. **Selection**
   - Resolve requested modules from a profile (`--template enterprise`), explicit flags (`--features auth,docker`), or interactive CLI prompts.
3. **Dependency Resolution**
   - Expand `requires` transitively, construct a Directed Acyclic Graph (DAG), detect any cycles, and produce a deterministic topological installation order. Filter out modules already recorded as installed.
4. **Compatibility Validation**
   - Check `conflicts` across selected and already-installed modules, verify Node.js / Next.js / foundation version constraints, and verify `envVars` key collisions. Abort before touching disk if any constraint fails.
5. **Installation Planning**
   - Compute the complete execution plan in memory: files to create, files to update, config mutations, env schema additions, and deduplicated `dependencies` / `devDependencies`.
   - If `--dry-run` is active, print the structured plan and exit `0` here.
6. **File Generation (Staged)**
   - Render template files and evaluate conditional bridge files (`enhances` / `condition`) into an isolated staging workspace, checking target paths for pre-existing user modifications.
7. **Configuration Merging**
   - Apply structured `configOperations`, update `.env.example` and `src/config/env.{server,client}.ts`, update `package.json` dependencies/scripts, and update `next-foundation.json` metadata in the staged transaction.
8. **Dependency Installation**
   - Commit staged files to the project directory and invoke the detected package manager (`pnpm`, `npm`, `yarn`, or `bun`) unless `--skip-install` was passed.
9. **Post-Installation Validation**
   - Verify expected files and lockfile integrity (and run lightweight health assertions). If a fatal failure occurs during Stages 6–8, trigger the rollback strategy.

---

## 5. Safety, Determinism & Reliability Requirements

### Deterministic Generation
- Given the same CLI version, profile, and set of module IDs, the generated file tree, provider nesting order, `package.json` key sorting, and formatted code must be byte-for-byte identical regardless of argument order (`--features query,auth` === `--features auth,query`).

### Idempotent Installation
- Running `next-foundation-cli add auth` when `auth` is already installed at the compatible version must be a clean no-op with an informative message and exit code `0`—never duplicating providers, `.env.example` keys, or scripts.

### Circular Dependency & Conflict Detection
- Cycle detection uses Kahn's / DFS three-color graph traversal during Stage 3. Any cycle in module manifests fails monorepo CI tests (P16/P18) and aborts CLI planning immediately with the exact dependency chain.
- Conflicting modules report both conflicting IDs and the reason before any filesystem writes occur.

### Dependency Deduplication
- All module manifests within a single Next Foundation release draw package version ranges from a single central dependency catalog in `@next-foundation/generator-core` so two modules never request incompatible versions of `zod` or `@tanstack/react-query`.

### Safe File Modification & Preservation of User Code
- **Never silently overwrite user files.**
- `next-foundation.json` stores SHA-256 checksums of originally generated managed files.
- Before modifying or replacing any existing file:
  - If content matches the expected target output: skip (idempotent).
  - If the file is unmodified from its original generated hash: safe to update during controlled module wiring.
  - If the user has modified the file (or created a file at a colliding path): prompt interactively (`diff` preview / skip / abort) or fail safely with exit code `3` in `--non-interactive` mode unless explicitly forced.

### Path Traversal Prevention
- Every `target` path in a manifest or generator argument is normalized and resolved against `path.resolve(projectRoot)`.
- Any path containing null bytes, absolute drive roots, symlinks escaping `projectRoot`, or resolving outside `projectRoot` (`path.relative(projectRoot, resolved).startsWith("..")`) is rejected immediately as a security violation.

### Dry-Run Support
- `--dry-run` executes Stages 1–5 (including conflict checks and user-file collision detection) with zero filesystem mutations and zero network requests, printing planned file creations, config updates, and dependency additions.

### Failure Recovery & Rollback Strategy
- **Greenfield creation (`create-next-foundation`):** Writes into the newly created target directory; if generation or dependency installation fails, cleans up generated artifacts (never deleting a pre-existing non-empty directory).
- **Existing project mutation (`next-foundation-cli add` / `generate`):** Captures an in-memory/temporary backup snapshot of every existing file slated for mutation (`package.json`, `next-foundation.json`, `app-providers.tsx`, etc.) and tracks newly created paths. If Stages 6–8 fail, restores backed-up files atomically and removes newly created partial files, leaving the user's working tree in its pre-command state.

### Cross-Platform Filesystem Compatibility
- Manifests always store POSIX forward-slash paths (`src/features/auth/index.ts`), converted at OS I/O boundaries via `node:path`.
- Generated text files normalize line endings to `LF` (`\n`) accompanied by `.gitattributes` (`* text=auto eol=lf`) in `templates/base` to prevent CRLF churn on Windows.
- Generated filenames strictly avoid Windows reserved names (`CON`, `PRN`, `AUX`, `NUL`) and rely on `kebab-case` to avoid macOS/Windows case-insensitivity collisions.
