# Master Roadmap

This roadmap defines the 26 sequential phases (`P0`–`P25`) across 6 milestones (`v0.1.0`–`v1.0.0`) required to deliver **Next Foundation**.

> **Planning & Validation Principle:** Keep phase definitions concise here; detailed implementation plans are authored immediately before starting each phase. **Early module boundary isolation, unit testing, and compatibility checks begin during Milestone 2 (`P4`–`P9`) and Milestone 3 (`P10`–`P15`)**—validation is never postponed until `P16` or `P23`.

---

## Milestone 1 — Engineering Foundation (`v0.1.0`)

### P0 — Architecture & Engineering Standards
- **Phase identifier:** `P0`
- **Objective:** Establish the architectural blueprint, module/CLI contracts, ADRs, engineering/security/testing standards, Git workflow, roadmap, and AI agent guardrails.
- **Scope:** Repository/application/module/profile/CLI specifications, initial 10 ADRs, engineering & operational guides, 26-phase roadmap, PR template, and `AGENTS.md` / `CLAUDE.md` / `.cursor/rules/project.mdc`.
- **Dependencies:** None.
- **Expected deliverables:** `README.md`, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/project.mdc`, `.github/pull_request_template.md`, `docs/architecture/*`, `docs/adr/*`, `docs/guides/*`, `docs/roadmap/*`.
- **Acceptance criteria:** All architectural domains, 4 profiles, 17 modules, CLI contracts, 10 ADRs, and 26 phases documented consistently with zero application code or installed packages.
- **Expected branch:** `docs/p0-architecture`
- **Explicit out-of-scope items:** Initializing Next.js, creating `package.json` / `pnpm-workspace.yaml`, installing dependencies, or writing runtime/CLI code.
- **Status:** Completed

### P1 — Monorepo & Workspace Setup
- **Phase identifier:** `P1`
- **Objective:** Initialize the `pnpm` workspace monorepo, shared TypeScript base configurations, Changesets scaffolding, and directory skeletons.
- **Scope:** Root `package.json`, `pnpm-workspace.yaml`, `.nvmrc`/Node engine constraints, `.gitattributes`, `packages/shared-config` (`@next-foundation/config` TypeScript presets), `.changeset/` initialization, and Node/pnpm compatibility verification.
- **Dependencies:** `P0`
- **Expected deliverables:** Functional `pnpm` workspace, base `tsconfig` presets, root workspace scripts (`typecheck`, `lint`, `test`, `build` placeholders), verified `pnpm install`.
- **Acceptance criteria:** Workspace resolves cleanly with `pnpm install`; strict TypeScript configuration compiles cleanly across workspace packages; zero phantom dependencies.
- **Expected branch:** `feat/p1-monorepo` *(originally `chore/p1-monorepo-setup`)*
- **Explicit out-of-scope items:** Next.js app initialization, UI components, CLI command implementation, publishing packages.
- **Status:** Completed
- **Delivery notes:** root `lint`/`test` placeholder scripts were intentionally **not** created (only `build`, `typecheck`, `clean`, `changeset` exist); they arrive with their tooling in P3+. See [ADR-0011](../adr/0011-workspace-toolchain-baseline.md) for the verified toolchain.

### P2 — Core Next.js Foundation
- **Phase identifier:** `P2`
- **Objective:** Bootstrap `apps/playground` and `templates/base` on Next.js `16.x` (App Router), compatible React, strict TypeScript, Tailwind CSS v4, and validated environment configuration.
- **Scope:** Next.js 16 + React + Tailwind v4 compatibility verification, `src/` base layout (`app/`, `config/env.ts` with Zod, `lib/`, `types/`, `utils/`, `styles/`), root error/not-found boundaries, `.env.example`.
- **Dependencies:** `P1`
- **Expected deliverables:** Runnable `apps/playground` and clean `templates/base` baseline passing `next build`, `next start`, and `tsc --noEmit`.
- **Acceptance criteria:** Production build and dev server run cleanly; server/client env boundary (`server-only`) works; compatibility findings recorded in ADR-0004 if needed.
- **Expected branch:** `feat/p2-core-foundation` *(originally `feat/p2-core-nextjs`)*
- **Explicit out-of-scope items:** `shadcn/ui` catalog, authentication, API client, TanStack Query, i18n, CLI logic.
- **Status:** Completed
- **Delivery notes:** `src/config/env.ts` was split into `env.server.ts` (`server-only`) and `env.client.ts` (`NEXT_PUBLIC_*`) plus a shared `parse-env.ts`. `src/lib/`, `src/types/`, and `src/utils/` were **not** created because they would be empty (conditional directory inclusion rule). `apps/playground` is generated from `templates/base` and ignored by Git ([ADR-0012](../adr/0012-generated-playground-from-base-template.md)). Compatibility findings: [ADR-0004](../adr/0004-server-first-nextjs-architecture.md#p2-compatibility-verification).

### P3 — Code Quality & Developer Experience
- **Phase identifier:** `P3`
- **Objective:** Enforce static quality gates, architectural import boundaries, formatting, Git hooks, baseline Vitest runner, and GitHub Actions CI.
- **Scope:** ESLint flat config (including feature-to-feature and layer import boundary rules), Prettier, Husky + `lint-staged`, Vitest smoke runner for pure logic tests, GitHub Actions PR workflow (`lint`, `typecheck`, `test`, `build`), and GitLab CI reference template.
- **Dependencies:** `P2`
- **Expected deliverables:** Shared/standalone lint & format configs, architectural ESLint boundary rules, pre-commit hooks, green CI workflow, initial env/utility unit tests.
- **Acceptance criteria:** Intentional cross-feature import violation fails ESLint; `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` execute cleanly locally and in CI.
- **Expected branch:** `chore/p3-code-quality`
- **Explicit out-of-scope items:** Design system components, Playwright E2E, Storybook, CLI packages.
- **Status:** Completed
- **Delivery notes:** Delivered ESLint 9 flat config (type-aware typescript-eslint, `eslint-plugin-boundaries`, `import/no-cycle`, server/client import rule), `simple-import-sort`, Prettier (+ Tailwind plugin), Husky + lint-staged + Commitlint with a never-failing `prepare`, editor settings, root and template scripts, extended GitHub Actions CI, and `node:test` fixture suites proving positive and negative cases. **Deviations from the original scope:** the Vitest smoke runner and `pnpm test` are **not** delivered (no fake test scripts; the testing infrastructure belongs to `P13`), and the GitLab CI reference template is deferred to `P15` (DevOps & Deployment); the acceptance criterion for `pnpm test` therefore does not apply. **TypeScript is pinned to `6.0.3`** (supersedes the P2 TypeScript 7.0.2 choice) because typescript-eslint does not support TypeScript 7: [ADR-0013](../adr/0013-code-quality-toolchain-and-typescript-6-pin.md). Branch was `feat/p3-code-quality` per the P3 task instead of `chore/p3-code-quality`.

---

## Milestone 2 — Application Infrastructure (`v0.2.0`)

### P4 — Design System & Theme
- **Phase identifier:** `P4`
- **Objective:** Implement semantic design tokens, `shadcn/ui` core primitives (`ui` module candidate), icons, toasts, and flicker-free dark/light theming (`theme` module candidate).
- **Scope:** Tailwind CSS v4 `@theme` tokens (light/dark WCAG 2.2 AA contrast), `shadcn/ui` core primitives (`Button`, `Input`, `Label`, `Card`, `Dialog`, `DropdownMenu`, `Badge`, `Skeleton`), `lucide-react`, `sonner`, `next-themes` provider, and isolated module boundary check (verifying `base` works with and without `theme`).
- **Dependencies:** `P3`
- **Expected deliverables:** `src/components/ui/*`, `src/styles/globals.css` tokens, theme provider & toggle, component unit/a11y smoke tests.
- **Acceptance criteria:** Components meet keyboard/focus-visible/contrast standards in light and dark modes; no hydration mismatch warnings; clean module boundary documented.
- **Expected branch:** `feat/p4-design-system`
- **Explicit out-of-scope items:** Full dashboard/marketing page shells, complex `React Hook Form` wrappers, data tables, Storybook setup.
- **Status:** Completed
- **Delivery notes:** Delivered `components.json` (shadcn 4, style `radix-vega`, RSC, CSS variables, Lucide), 26 primitives in `src/components/ui/` (the scope list plus Toggle, Toggle Group, Textarea, Checkbox, Radio Group, Switch, Select, Avatar, Separator, Alert Dialog, Sheet, Popover, Tooltip, Tabs, Alert, Sonner, Scroll Area, Accordion), OKLCH semantic tokens including `success`/`warning`/`info`, `src/utils/cn.ts`, `ThemeProvider` + `ThemeSwitcher`, a root `Toaster`, and a reduced-motion rule. Upstream token values that failed WCAG AA were adjusted; `quality-fixtures/design-tokens.test.mjs` enforces contrast in both themes. ESLint rejects the `cn` package (the shadcn registry ignores the `utils` alias) and `next-themes` inside `components/ui`. The `ui`/`theme` boundary was verified by building a standalone copy without the theme files and dependency. The showcase lives in the new add-only `playground-overlay/` and never ships. `pnpm validate:standalone` now also starts the production server and checks the home page, the absence of the showcase, and the shadcn paths. **Deviation:** component unit/a11y smoke tests are deferred to `P13` (no test runner exists yet); P4 validation used the token contrast test, lint fixtures, and browser checks listed in the [Design System Guide](../guides/design-system.md#9-accessibility). Decisions: [ADR-0014](../adr/0014-design-tokens-shadcn-and-theming.md).

### P5 — Layouts & Shared Components
- **Phase identifier:** `P5`
- **Objective:** Build composable server-first application shells (`layouts` module candidate) and domain-agnostic shared UI compositions.
- **Scope:** Dashboard shell (responsive sidebar, topbar, breadcrumbs), public/marketing shell (header, footer, container), centered auth shell, and `src/components/shared/` (`PageHeader`, `EmptyState`, `ErrorState`, `ConfirmDialog`).
- **Dependencies:** `P4`
- **Expected deliverables:** Reusable layout shells keeping route content server-rendered (`children` slot pattern), shared UI components, behavioral component tests.
- **Acceptance criteria:** Responsive across mobile/tablet/desktop; Server Components nested inside layout shells do not become client-bundled; zero circular imports.
- **Expected branch:** `feat/p5-layouts-components`
- **Explicit out-of-scope items:** Real authentication session wiring, RBAC menu filtering (wired cleanly once P8 lands), i18n locale switchers.
- **Status:** Completed
- **Delivery notes:** Delivered a new `src/components/layouts/` element (`AppShell`, `AppHeader`, `DashboardLayout` + `DashboardBrand`, `PublicLayout`, `AuthLayout`, client `SidebarNav` and `PublicNav`/`PublicMobileNav`), shared components in `src/components/shared/` (`content/`: `PageContainer`, `PageHeader`, `SectionHeader`, `ContentCard`; `feedback/`: `EmptyState`, `ErrorState`, `ForbiddenState`, `LoadingState`, `PageSkeleton`; `navigation/`: `Breadcrumbs`, `SkipToContent`, `UserMenu`; `ConfirmDialog`), a typed navigation contract (`src/types/navigation.ts`) with a tested segment-aware matcher and `filterNavGroups` (`src/utils/navigation.ts`, `quality-fixtures/navigation.test.mjs`), and the shadcn `sidebar`, `collapsible`, and `breadcrumb` primitives with documented local changes plus contrast-tested sidebar tokens. No new dependencies. The P2 error and loading boundaries reuse `ErrorState`/`LoadingState`. ESLint: only `src/app` may import layouts, layouts may not import the theme module (fixtures for both directions). Playground-only demos in `playground-overlay/src/app/showcase/`; `pnpm validate:standalone` asserts `/showcase` is absent. Browser validation found and fixed three bugs (drawer and `ConfirmDialog` focus not restored to their opener; drawer not closing after a link because the tooltip's `onClick` replaced the link's handler) and a stale parallel-route breadcrumb slot in Next.js 16.4.6, worked around with client-derived breadcrumbs. **Deviations:** branch `feat/p5-layouts` per the P5 task instead of `feat/p5-layouts-components`; behavioral component tests are deferred to `P13` (no test runner yet), replaced by pure-function, contrast, and lint-fixture tests plus the recorded browser checks in the [Layouts Guide](../guides/layouts.md#11-accessibility). Decisions: [ADR-0015](../adr/0015-layout-shells-and-shared-components.md).

### P6 — API & Networking Layer
- **Phase identifier:** `P6`
- **Objective:** Implement the zero-dependency native `fetch` HTTP layer (`api` module candidate) and optional OpenAPI typing workflow (`openapi` module candidate).
- **Scope:** `serverFetch` and `clientFetch` instances, `ApiError` normalization, `AbortSignal` + timeout handling, safe-method-only bounded retry utility, standard pagination types, OpenAPI schema codegen contract, and unit/MSW tests verifying standalone isolation from `query` and `auth`.
- **Dependencies:** `P3`
- **Expected deliverables:** `src/lib/api/*`, pagination/error contracts, OpenAPI integration pattern, comprehensive unit tests covering timeouts, cancellations, retries, and `POST` non-retry safety.
- **Acceptance criteria:** Unsafe mutations (`POST`/`PATCH`/`DELETE`) never auto-retry; server credentials cannot be imported in client bundles; passes strict `tsc` and Vitest suite.
- **Expected branch:** `feat/p6-api-networking`
- **Explicit out-of-scope items:** TanStack Query hooks, authentication cookie management, UI data grids.
- **Status:** Completed
- **Delivery notes:** Delivered `src/lib/api/` (`createHttpClient`; `serverApi` behind `import "server-only"` and `clientApi`; `ApiError` with seven kinds, type guards, RFC 9457/7807 parsing and an `errorAdapter`; URL path guard; operation-wide deadline and cancellation; opt-in retry restricted to `GET`/`HEAD` (and `POST`/`PATCH` only with `Idempotency-Key`) with `Retry-After`, backoff, and jitter; per-client hooks; authenticated-cache guard; Next.js `cache`/`next` pass-through), `src/types/pagination.ts`, optional `API_BASE_URL` and `NEXT_PUBLIC_API_BASE_URL` (documented in `.env.example`), and no new dependencies. Tests: 120 Node-runner tests in `quality-fixtures/api-*.test.mjs` (injected fetch, a real local HTTP server, TypeScript compiler API typing, structure checks), run by `pnpm test:api`, `pnpm check:architecture`, and a named CI step; lint fixtures prove `serverApi` cannot be imported by Client Components and the core stays framework-free. `pnpm validate:standalone` also runs the networking tests against the standalone copy, builds probe routes to prove the private URL never reaches client bundles, and asserts the demo routes are absent. The playground-only `/showcase/networking` demonstrates success, loading, empty, validation, server error, timeout, retry, non-retried `POST`, runtime validation, and cancellation. **Deviations:** branch `feat/p6-api-layer` per the P6 task instead of `feat/p6-api-networking`; Vitest and MSW tests are deferred to `P13` (the Node test runner covers the layer meanwhile); the OpenAPI codegen workflow remains a documented integration contract (generated types fit the generic or schema argument) and is not implemented. Decisions: [ADR-0016](../adr/0016-native-fetch-http-client.md); guide: [API & Networking](../guides/api-networking.md).

### P7 — State Management
- **Phase identifier:** `P7`
- **Objective:** Establish client-side server state (`query` module candidate), opt-in scoped client UI state (`zustand` module candidate), and typed URL search-parameter helpers.
- **Scope:** TanStack Query v5 `QueryClient` factory, RSC `HydrationBoundary` helper, `QueryProvider` + dev-only Devtools, SSR-safe Zustand store factory pattern, URL filter/pagination state hook patterns, and compatibility checks confirming `query` + `api` interoperate while `zustand` remains optional.
- **Dependencies:** `P6`
- **Expected deliverables:** Query provider/hydration utilities, sample feature query slice, SSR-safe Zustand store pattern, state-boundary unit tests.
- **Acceptance criteria:** Zero cross-request state leakage in SSR; zero server state duplicated in Zustand; `query` and `zustand` cleanly decoupled from each other.
- **Expected branch:** `feat/p7-state-management`
- **Explicit out-of-scope items:** Complex form builders, authentication session storage, global Redux-style state.
- **Status:** Completed
- **Delivery notes:** Added `@tanstack/react-query`, `@tanstack/react-query-devtools` (v5), and `zustand` (v5) to `templates/base`. Delivered `src/lib/query/` (`createQueryClient` with documented defaults and per-section overrides; a retry policy that retries only transient `ApiError`s once and honors a bounded `Retry-After`, with the HTTP clients left retry-free so Query is the single retry owner; `getQueryClient` browser singleton; `getServerQueryClient`, a `server-only` request-scoped client via `cache()`; `describeQueryError`), `src/providers/query-provider.tsx` plus a lazy, development-only Devtools component in the still-Server-Component root layout, `src/lib/state/` (`createStoreContext`, `createSafeJsonStorage`), and URL helpers (`src/utils/search-params.ts`, `src/hooks/use-search-param-updates.ts`). The playground-only example (`playground-overlay/`: `features/people`, `stores/density.store.ts`, `/api/playground/people`, `/showcase/state`) demonstrates keys, `queryOptions`/`infiniteQueryOptions` bound to `clientApi` and `serverApi`, server prefetch with `HydrationBoundary` (no refetch after hydration), create/update/delete mutations, an optimistic rename with rollback and scoped concurrency, page, cursor, and infinite pagination, a request-scoped Zustand selection store, a persisted density preference (`partialize`, version, validated `merge`, `migrate`, `skipHydration`), URL-owned filters, and feature-level Sonner decisions. ESLint: stores may not import `@tanstack/*`, `@/lib/query/*`, or `@/lib/api/*`; `src/lib/query/` may not import Zustand (7 fixtures). Tests: 111 Node-runner tests in `quality-fixtures/state-*.test.mjs`, run by `pnpm test:state`, `pnpm check:architecture`, a named CI step, and `pnpm validate:standalone` (which also scans production chunks for Devtools and asserts the example routes are absent). Browser validation of `/showcase/state` covered SSR hydration, history navigation, debounced search, rollback of a failing rename, create validation, delete confirmation, load more, and preference persistence. **Deviations:** the `query` and `zustand` dependencies live in the base template until `P16` extracts the modules; behavioral component tests are deferred to `P13`; the optional retry showcase is omitted because retry behavior is covered by executable tests; browser validation ran outside the sandbox because `next dev` cannot start inside it; no `HydrationBoundary` helper component was added because the native boundary needs no wrapper. Decisions: [ADR-0017](../adr/0017-tanstack-query-and-zustand-state-architecture.md); guide: [State Management](../guides/state-management.md).

### P8 — Authentication & Authorization
- **Phase identifier:** `P8`
- **Objective:** Implement the backend-independent `AuthAdapter` contract (`auth` module candidate) and permission-based access control (`rbac` module candidate).
- **Scope:** Server-only session resolver (`getSession`, `requireSession`), secure `HttpOnly`/`Secure`/`SameSite` cookie session reference adapter, route protection & sign-in/sign-out scaffolds, server DAL permission guards (`hasPermission`, `requirePermission`), declarative `<Can>` UI helper, and standalone compatibility check (`auth` with and without `rbac`).
- **Dependencies:** `P5`, `P6`
- **Expected deliverables:** `src/lib/auth/*`, `src/features/auth/*`, RBAC permission engine, unit & integration tests covering unauthorized/forbidden paths and CSRF/cookie flags.
- **Acceptance criteria:** Zero tokens in `localStorage`; authorization enforced on server boundaries; swapping `AuthAdapter` requires zero edits in feature/RBAC consumers.
- **Expected branch:** `feat/p8-auth-authorization`
- **Explicit out-of-scope items:** Built-in user database/ORM, OAuth provider vendor lock-in, SaaS billing/subscriptions.
- **Status:** Completed
- **Delivery notes:** Delivered a zero-new-dependency, backend-independent auth and RBAC foundation in `templates/base`: `src/lib/auth/` (`types.ts` with strict `Session` vs `PublicSession` separation, `errors.ts` with `AuthenticationError` and uniform login enumeration normalization, `contracts.ts` `AuthAdapter` + `SessionStore`, `permissions.ts` deny-by-default role/permission predicates, `redirects.ts` open-redirect sanitizer, `navigation.ts` immutable `filterNavigationByAccess`, `adapters/rest-adapter.ts` `createRestAuthAdapter` over P6 `HttpClient`), `src/lib/auth/server/*` behind `import "server-only"` (`session-codec.ts` `HKDF-SHA256` + `AES-256-GCM` AEAD with AAD cookie-name binding and `3,800`-byte ceiling plus `HMAC-SHA256` opaque handles, `cookies.ts` `__Host-nf_session` / `__Host-nf_csrf` in production and `nf_session` / `nf_csrf` on local HTTP dev, `csrf.ts` method + `Sec-Fetch-Site` + `Origin`/`Referer` + session-bound HMAC double-submit verification, `refresh.ts` process-local single-flight refresh coordinator with rotation and logout tombstones, `session.ts` request-memoized `getSession`/`requireSession`/login/logout, `authorization.ts` server RBAC guards, `route-access.ts` page/handler/preliminary `proxy.ts` helpers, `api.ts` `serverAuthenticatedApi` & `mutableAuthenticatedApi` with safe `GET`/`HEAD` single replay and non-replayed unsafe mutations), scoped client `AuthProvider` (`src/providers/auth-provider.tsx`), hooks (`useAuth`, `useSession`, `usePermission`, `useRole` in `src/hooks/use-auth.ts`), explicit presentational UX guards (`AuthGuard`, `GuestGuard`, `PermissionGuard`, `RoleGuard` in `src/components/shared/auth/` in place of a generic `<Can>`), user/tenant-scoped TanStack Query cache isolation (`src/lib/auth/client/query-isolation.ts` with `scopedQueryKey`, `clearPrivateQueryCache`, and epoch-guarded stale write eviction preserving `meta: { authScope: "public" }`), and optional server-only `AUTH_*` + `SKIP_ENV_VALIDATION` contracts in `src/config/env.server.ts`. Root `src/app/layout.tsx` remains free of `AuthProvider` so `/` stays statically prerendered. ESLint enforces server/client `/server/` boundaries, blocks server imports in isomorphic/client auth modules, and blocks auth imports in layouts and Zustand stores (7 fixtures). Tests: 41 Node-runner tests in `quality-fixtures/auth-*.test.mjs` (`pnpm test:auth`), wired into `pnpm check:architecture`, GitHub Actions CI, and `pnpm validate:standalone` (which also verifies `AUTH_SECRET` non-leakage, static `/` build without auth env vars, and absence of demo routes). Playground-only showcase in `playground-overlay/` (`/showcase/auth`, `/showcase/auth/login`, `/showcase/auth/protected`, `/showcase/auth/admin`, `/api/playground/auth-session/*`, `features/auth-showcase/`) verified in both development and production browser runs. **Deviations:** branch `feat/p8-authentication` per the P8 task instead of `feat/p8-auth-authorization`; demo sign-in/showcase feature lives in `playground-overlay/src/features/auth-showcase/` rather than shipping demo UI in `templates/base/src/features/auth/`; explicit `AuthGuard`/`GuestGuard`/`PermissionGuard`/`RoleGuard` components replace the single `<Can>` name; behavioral RTL/Playwright tests remain deferred to `P13` (covered by the 41 Node-runner tests and recorded browser checks). Decisions: [ADR-0007](../adr/0007-backend-independent-authentication.md), [ADR-0018](../adr/0018-authentication-session-and-rbac-architecture.md); guide: [Authentication & Authorization](../guides/authentication.md).

### P9 — Forms & Data Management
- **Phase identifier:** `P9`
- **Objective:** Deliver accessible schema-driven forms (`forms` module candidate) and server/client data tables (`data-table` module candidate).
- **Scope:** `React Hook Form` + Zod field primitives (`aria-invalid`, `aria-describedby`, server validation error mapping, optimistic/pending submit states), `@tanstack/react-table` reusable data table (sorting, filtering, URL-synced pagination, empty/loading skeletons), and reference vertical feature slice (`features/users`) proving end-to-end Milestone 2 module synergy.
- **Dependencies:** `P4`, `P7`, `P8`
- **Expected deliverables:** Accessible form & data-table primitives, reference `users` feature slice, behavioral RTL tests for keyboard/validation/table interactions.
- **Acceptance criteria:** WCAG 2.2 AA form error associations pass; table state syncs cleanly with URL params; `forms` and `data-table` remain independently usable without requiring each other.
- **Expected branch:** `feat/p9-forms-data`
- **Explicit out-of-scope items:** Spreadsheet-grade virtualized editing grids, WYSIWYG rich-text editors.
- **Status:** **Completed** (merged to `main` through PR #10 from `feat/p9-forms-data-management`).
- **Delivery notes:** Added `react-hook-form` 7, `@hookform/resolvers`, `@tanstack/react-table` 8, and, because the shadcn Calendar imports them, `react-day-picker` 10 and `date-fns` 4 to `templates/base`. Delivered `src/lib/forms/` (Zod value builders: `numberInput` that keeps an empty field empty, never `0` or `NaN`; `dateOnlyInput`, `dateRangeInput`, `requiredDateRangeInput`; `fileListInput` with accept, size, and count rules; backend field-error mapping from P6 `ApiError` for RFC 9457 and ASP.NET Core `ValidationProblemDetails`, with allowlisted field names, prototype-path rejection, and a split between validation errors and other failures in `handleSubmitError`; `singleFlight` and the `beforeunload` guard), `src/utils/dates.ts` (date-only values kept distinct from local and UTC instants), `src/hooks/use-unsaved-changes.ts` (listener only while dirty, plus a `ConfirmDialog` for in-app exits, no router or history patching), 15 accessible components in `src/components/shared/forms/` (`FormField`, input, textarea, number, select, multi-select, combobox, checkbox, radio group, switch, date picker, date range picker, file upload with revoked previews, error summary, actions), `src/lib/data-table/` (`useDataTable` client/server options, page math for known and unknown totals and zero- or one-based backends, sort allowlists, selection scoped to visible rows, URL search-param builders) and `src/components/shared/data-table/` (table, toolbar, search, faceted filter, date filter, column visibility, selection actions, pagination, loading/empty/error states), and the Calendar, Field, and Table primitives (32 total). ESLint keeps shared form and table code free of fetching, the Query cache, auth, Zustand, and each other (13 fixtures). Tests: 63 Node-runner tests in `quality-fixtures/forms-*.test.mjs` and `quality-fixtures/data-table-*.test.mjs` (`pnpm test:forms`, `pnpm test:data-table`), wired into `pnpm check:architecture`, CI, and `pnpm validate:standalone`; they found and fixed a real bug where Zod 4 rejected a URL with a missing table parameter. Browser validation found a P8 bug: `AuthProvider` created its query cache guard during render, so Strict Mode left an orphaned guard that evicted every user-scoped query result and caused an endless refetch loop; the guard now lives in an effect and, when it attaches, removes every private entry not tagged with the active identity (ADR-0019, three regression tests in `pnpm test:auth`). Browser verification in development (Strict Mode on) and production covered request settling, selection across refetches, cursor and page pagination, sort, search, Back/Forward, create/edit/delete, logout, and user and tenant switches. The playground-only reference slice (`playground-overlay/`: `features/projects`, `/api/playground/projects/*`, `/showcase/data-management`) covers a server table with URL state, permissions, bulk archive, and delete confirmation; a client-mode table; a cursor table; create and edit forms with field arrays, conditional fields, cross-field rules, dependent selects, async owner options, and backend error mapping; and cancellable attachment uploads. **Deviations:** branch `feat/p9-forms-data-management` per the P9 task instead of `feat/p9-forms-data`; the reference slice is the playground-only `projects` feature instead of a shipped `features/users`, because generated apps must not contain fake business features; the new dependencies live in the base template until `P16` extracts modules; the single `useReactTable` call carries a justified `react-hooks/incompatible-library` disable plus `"use no memo"`; RTL keyboard and interaction tests remain deferred to `P13`, covered meanwhile by Node-runner tests that drive real TanStack Table and Zod instances. Decisions: [ADR-0019](../adr/0019-forms-and-data-table-architecture.md); guide: [Forms & Data Management](../guides/forms-data-management.md).

---

## Milestone 3 — Production Engineering (`v0.3.0`)

### P10 — Internationalization & SEO
- **Phase identifier:** `P10`
- **Objective:** Add App Router localization (`i18n` module candidate) and technical SEO infrastructure (`seo` module candidate).
- **Scope:** `next-intl` server/client setup, typed message catalogs, locale switcher, metadata builder helpers, dynamic `sitemap.ts` and `robots.ts`, canonical/`hreflang` alternates, and safe JSON-LD structured data helpers. Verify `i18n` alone, `seo` alone, and `i18n + seo` combined.
- **Dependencies:** `P5`
- **Expected deliverables:** `src/i18n/*`, SEO metadata/sitemap/robots/JSON-LD utilities, unit tests for metadata and localized URL generation.
- **Acceptance criteria:** Server Components translate with zero client dictionary bloat unless client keys are opted in; JSON-LD escapes script-breaking characters safely.
- **Expected branch:** `feat/p10-i18n-seo`
- **Explicit out-of-scope items:** Third-party TMS SaaS sync (Crowdin/Lokalise), headless CMS SDKs.
- **Status:** **Completed** (implementation and final local verification complete; changes uncommitted on `feat/p10-i18n-seo`; commit, merge, and remote CI pending).
- **Delivery notes:** Added `next-intl` 4 and, as a type-only dev dependency, `schema-dts` to `templates/base`. **i18n:** `en` and `tr` (default `en`, `localePrefix: "always"`, cookie then `Accept-Language` detection) configured in `src/i18n/config.ts`; every page moved under `src/app/[locale]/` with a pass-through root layout, `generateStaticParams`, `<html lang dir>`, a catch-all that renders the localized 404, a client `[locale]/not-found.tsx`, and a root `not-found.tsx` for paths outside any locale; every localized page and layout calls `resolveRequestLocale(params)` so pages stay statically rendered, with explicit `LocaleParams` route props. `src/proxy.ts` composes next-intl with the P8 cookie pre-check (after locale negotiation, redirecting to the localized login with a sanitized localized `returnTo`) and the `X-Robots-Tag` header. Namespaced catalogs in `messages/<locale>/` typed through `AppConfig`, missing messages thrown outside production and backed by the English catalog in production, only the `common` and `errors` namespaces serialized to the browser (`ClientMessagesProvider` for more), named ICU formats with an explicit `UTC` time zone, request-scoped localized Zod error maps and validators, backend error-code mapping, localized label adapters for the locale-agnostic shared components, and an accessible `LanguageSwitcher` that keeps the path, query, and fragment and restores focus after the remount. **SEO:** `src/config/site.ts` (no invented organization or social accounts), trusted absolute URLs from `NEXT_PUBLIC_APP_URL` only, an explicit indexing policy (`noindex` unless a production build, `DEPLOYMENT_ENV=production`, `SITE_INDEXING=index`, and an `https` site URL), `buildPageMetadata` / `buildLocalizedMetadata` (canonical, `hreflang` with `x-default`, robots, Open Graph, Twitter), `robots.ts`, an allowlist `sitemap.ts` with locale alternates, a per-locale Open Graph image without font fetches, and script-safe JSON-LD (`WebSite`, `BreadcrumbList`, `Organization` only when configured). The root `loading.tsx` was removed so `notFound()` and server redirects keep their `404` and `307` status codes. ESLint keeps `src/lib/seo` locale-agnostic and configuration reads in `*.server.ts`. Tests: 97 Node-runner tests (`pnpm test:i18n`: 63 catalog, boundary, formatting, validation, routing, and Proxy tests; `pnpm test:seo`: 34 URL, indexing, metadata, sitemap, and JSON-LD tests), wired into `pnpm check:architecture`, CI, and `pnpm validate:standalone` (which also checks status codes, redirects, `X-Robots-Tag`, robots.txt, the sitemap, the Open Graph image, and localized 404s against a production server). Playground overlay routes moved under `[locale]` with localized links and auth redirects, every playground page `noindex`, and `/[locale]/showcase/i18n` added. Browser checks ran in development and production. **Deviations:** "`i18n` alone, `seo` alone, and combined" is verified through import boundaries (SEO helpers never import i18n, enforced by ESLint; the two meet only in `src/i18n/seo.server.ts` and `src/proxy.ts`), not through separate builds, which need the `P16`–`P18` module engine; older playground showcases keep English demo content; behavioral component and end-to-end tests remain deferred to `P13`. Decisions: [ADR-0020](../adr/0020-internationalization-and-seo-architecture.md); guides: [Internationalization](../guides/i18n.md), [SEO](../guides/seo.md).

### P11 — Security & Error Handling
- **Phase identifier:** `P11`
- **Objective:** Harden HTTP security headers, Content Security Policy, CSRF defenses, rate-limit hooks, and structured application error recovery.
- **Scope:** CSP & security headers (`nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`), safe redirect validator, Server Action / Route Handler error boundary contracts, polished `error.tsx` / `global-error.tsx` / `not-found.tsx` flows, and automated `pnpm audit` CI gate.
- **Dependencies:** `P8`, `P10`
- **Expected deliverables:** Hardened security header configuration, redirect/input sanitizers, unified error boundaries, security regression unit tests.
- **Acceptance criteria:** Open-redirect and XSS test vectors rejected; CSP does not break Next.js hydration or `next-themes`; error boundaries never leak server stack traces in production builds.
- **Expected branch:** `feat/p11-security-errors`
- **Explicit out-of-scope items:** WAF/Cloudflare infrastructure provisioning, penetration testing services.
- **Status:** Completed (verified locally on `feat/p11-security`; commit and merge pending). Rate limiting is represented in the error contract only; enforcement needs shared storage and belongs to the deployment or backend ([ADR-0021](../adr/0021-security-headers-csp-and-error-handling.md)).

### P12 — Performance & Caching
- **Phase identifier:** `P12`
- **Objective:** Define explicit Next.js 16 caching/revalidation patterns, bundle analysis tooling, asset optimization conventions, and client JS budgets.
- **Scope:** Explicit cache-tag & revalidation helpers, `@next/bundle-analyzer` integration, `next/font` and `next/image` configuration baselines, barrel-file/tree-shaking audit across all Milestone 2–3 code, and documented client bundle budgets.
- **Dependencies:** `P9`, `P10`, `P11`
- **Expected deliverables:** Caching guide & utilities, `analyze` script, bundle size budget verification check in CI.
- **Acceptance criteria:** Zero unintended dynamic route bailouts on static pages; client bundle stays within defined budget; `lucide-react` and UI primitives tree-shake cleanly.
- **Expected branch:** `perf/p12-performance-caching`
- **Explicit out-of-scope items:** Redis/external distributed cache server provisioning.
- **Status:** Completed (verified locally on `feat/p12-performance`; commit and merge pending)

### P13 — Testing Infrastructure
- **Phase identifier:** `P13`
- **Objective:** Complete full-stack testing capabilities (`testing` and `storybook` module candidates) across Vitest, RTL, MSW, Playwright, and Storybook.
- **Scope:** Composable `renderWithProviders` test harness, MSW server/browser handler architecture, Playwright multi-browser E2E config & critical-journey specs (auth, forms, i18n/navigation), Storybook Next.js 16 + Tailwind v4 + `addon-a11y` setup, and CI E2E execution.
- **Dependencies:** `P9`, `P10`, `P11`
- **Expected deliverables:** Complete `testing` and `storybook` module candidates, E2E suite running against production build in CI, core component stories.
- **Acceptance criteria:** Unit, component, MSW integration, Playwright E2E, and Storybook build all pass cleanly in CI without flaky network dependencies.
- **Expected branch:** `test/p13-testing-infrastructure`
- **Explicit out-of-scope items:** Paid cloud visual-regression SaaS subscriptions (Chromatic/Percy).
- **Status:** **Completed** (verified locally; commit and merge pending)
- **Delivery notes:** Delivered Vitest 5 + Vite 7 + Testing Library + user-event + MSW 2 + Playwright (Chromium) in `templates/base` with `src/test/` harness (`renderWithProviders`, fixtures, MSW handlers), coverage reporting without percentage gates, representative unit/component/integration specs (auth/RBAC, forms, CRUD, query caching, locale paths, errors), Strict Mode AuthProvider subscription-leak / private-cache isolation regression, lean E2E for locale routing and home/error smoke, CI Vitest + E2E jobs, and standalone `pnpm test` ([ADR-0023](../adr/0023-application-testing-harness.md), [guide](../guides/testing-strategy.md)). **Accepted deviations:** branch `feat/p13-testing` per the P13 task; Storybook + a11y deferred to P16 modularization (not installed in generated apps); Playwright is Chromium-only; existing `quality-fixtures` Node suites are preserved rather than migrated.

### P14 — Observability & Monitoring
- **Phase identifier:** `P14`
- **Objective:** Implement vendor-neutral OpenTelemetry instrumentation, structured logging, Core Web Vitals reporting, and an optional Sentry adapter (`monitoring` module candidate).
- **Scope:** `src/instrumentation.ts` with `@vercel/otel` / OpenTelemetry SDK patterns, structured JSON server logger with request correlation IDs, `useReportWebVitals` hook contract, and clean opt-in Sentry error-reporting adapter boundary.
- **Dependencies:** `P11`, `P12`
- **Expected deliverables:** `monitoring` module assets, structured logger, Web Vitals reporter, unit tests verifying secret redaction in logs.
- **Acceptance criteria:** Telemetry initializes cleanly in Node server runtime; logs redact `Authorization`/`Cookie`/secret fields; Sentry remains strictly optional.
- **Expected branch:** `feat/p14-observability-monitoring`
- **Explicit out-of-scope items:** Vendor-specific Datadog/NewRelic Terraform infrastructure.
- **Status:** Completed (verified locally on `feat/p14-observability`; commit/merge pending)
- **Delivery notes:** Delivered `src/config/monitoring.ts`, `src/lib/monitoring/*` (structured logger, correlation, ALS context, API hooks, Web Vitals helpers, OTel register helper, optional Sentry adapter, deduped `reportServerError`), `src/instrumentation.ts` (`register` + `onRequestError`), Proxy `x-request-id`, P6/auth client hooks, gated `WebVitalsGate`, env contract, ADR-0024 (renumbered after P13 took ADR-0023), observability guide; 28 `pnpm test:monitoring` tests. Sentry remains install-optional; OTel peers are present but registration is env-gated.

### P15 — DevOps & Deployment
- **Phase identifier:** `P15`
- **Objective:** Deliver production containerization (`docker` module candidate), health endpoints, and generated-project CI/CD templates for GitHub Actions and GitLab CI.
- **Scope:** Multi-stage non-root `Dockerfile` leveraging Next.js `output: "standalone"`, `.dockerignore`, `docker-compose.yml` local verification file, `/api/health` readiness endpoint, and standalone CI pipeline templates for generated projects.
- **Dependencies:** `P13`, `P14`
- **Expected deliverables:** `docker` module assets, health route, generated-app `.github/workflows/ci.yml` and `.gitlab-ci.yml` templates, container build/health smoke check in CI.
- **Acceptance criteria:** Docker image builds reproducibly, runs as non-root user, passes `/api/health` check, and keeps runtime image lean.
- **Expected branch:** `chore/p15-devops-deployment`
- **Explicit out-of-scope items:** Kubernetes Helm charts, AWS/GCP/Azure cloud Terraform modules.
- **Status:** Completed (implementation on `feat/p15-devops`; merge pending)
- **Delivery notes:** Delivered `output: "standalone"`, multi-stage non-root `Dockerfile` + `.dockerignore` + Compose verification, `GET /api/health` (fixed `{ status: "ok" }` only), graceful SIGTERM logging via instrumentation, generated-app GitHub Actions / GitLab CI / Dependabot, monorepo Dependabot + Container image CI job (`scripts/validate-docker.mjs`), and [deployment guide](../guides/deployment.md) ([ADR-0025](../adr/0025-devops-containerization-and-ci-templates.md)). Assets remain in `templates/base` for P16 `docker` extraction. **Deviations:** branch `feat/p15-devops` per the task (roadmap expected `chore/p15-devops-deployment`); no Helm/Terraform.

---

## Milestone 4 — Modular Template System (`v0.4.0`)

### P16 — Module Architecture
- **Phase identifier:** `P16`
- **Objective:** Extract capabilities built in `apps/playground` into `templates/base` and 17 self-contained declarative `modules/<id>/` directories backed by `@next-foundation/generator-core` manifest schemas.
- **Scope:** Finalize Zod `ModuleManifest` schema in `packages/generator-core`, extract `templates/base` + all 17 module directories (`ui`, `theme`, `layouts`, `api`, `auth`, `rbac`, `query`, `zustand`, `forms`, `data-table`, `i18n`, `seo`, `testing`, `storybook`, `openapi`, `monitoring`, `docker`), centralize dependency version catalog, and build DAG/cycle/conflict resolver.
- **Dependencies:** `P15`
- **Expected deliverables:** `packages/generator-core` manifest & DAG engine, clean `templates/base`, 17 validated `modules/*/module.json` packages, unit tests for cycle/conflict/determinism.
- **Acceptance criteria:** Every module manifest validates against schema; DAG topological sort is deterministic and cycle-free; `templates/base` contains zero unselected module residue.
- **Expected branch:** `feat/p16-module-architecture`
- **Explicit out-of-scope items:** Interactive CLI prompts, npm publishing.
- **Status:** Completed (on `feat/p16-module-architecture`; merge pending)
- **Delivery notes:** Minimal `templates/base` (five runtime deps) builds and serves `/` with security-only Proxy. Seventeen manifests validate against the catalog; Storybook/OpenAPI are stubs. API monitoring hooks, RBAC hooks, and graceful shutdown were decoupled to break `api↔monitoring`, `auth↔rbac`, and `docker↔monitoring` require-cycles. Full-feature playground/standalone compose via generator staging + `templates/integrations/full` ([ADR-0026](../adr/0026-p16-composed-playground.md)). Profiles, structured config merger, and CLI deferred to P17–P21. Residual optional cross-imports in some module sources still assume the full overlay (P18 bridges).

### P17 — Project Profiles
- **Phase identifier:** `P17`
- **Objective:** Author the four declarative project profiles (`minimal`, `enterprise`, `saas`, `public-web`) and profile-plus-feature resolution rules.
- **Scope:** `profiles/minimal.json`, `profiles/enterprise.json`, `profiles/saas.json`, `profiles/public-web.json`, profile-to-module resolver supporting `--features` overrides, and profile-specific metadata/layout defaults.
- **Dependencies:** `P16`
- **Expected deliverables:** Four profile manifests in `profiles/`, profile resolution API in `@next-foundation/generator-core`, unit tests covering profile + custom `--features` expansion.
- **Acceptance criteria:** Every profile resolves exclusively through `templates/base` + `modules/*` with zero duplicated Next.js template trees; matches the documented compatibility matrix.
- **Expected branch:** `feat/p17-project-profiles`
- **Explicit out-of-scope items:** SaaS billing/subscriptions, interactive CLI UI.
- **Status:** Completed
- **Delivery notes:** Manifests declare `modules`, `recommended`, and metadata only—no duplicated trees. `resolveProfile` unions includes, subtracts excludes, then calls P16 `resolveModules`; unfinished `storybook`/`openapi` are non-selectable. Tests cover matrix selections, overrides, dependency closure, conflicts, excluded-required, and determinism. Composition builds and CLI remain P18–P19.

### P18 — Template Composition & Validation
- **Phase identifier:** `P18`
- **Objective:** Implement the file staging, structured config merging (`package.json`, `env.ts`, `next.config.ts`, `app-providers.tsx`), and automated composition matrix test suite.
- **Scope:** Composition & config-merge engine in `@next-foundation/generator-core`, cross-module conditional bridges (`i18n + seo`, `api + auth`, `testing + query`, plus the residual optional imports listed in [ADR-0026](../adr/0026-p16-composed-playground.md#p18-residual-optional-cross-imports--resolved)), `next-foundation.json` emitter, and integration tests compiling & building all 4 profiles plus key custom combinations.
- **Dependencies:** `P17`
- **Expected deliverables:** Complete template composer in `@next-foundation/generator-core`, `tests/integration/` composition matrix suite.
- **Acceptance criteria:** All 4 profiles and tested custom module combinations pass `tsc --noEmit`, `eslint`, `vitest`, and `next build` in isolated temp directories with deterministic byte-identical output.
- **Expected branch:** `test/p18-template-validation`
- **Explicit out-of-scope items:** Public CLI argument parsers and interactive prompts.
- **Status:** Completed
- **Delivery notes:** Implemented on `feat/p18-template-composition`. `composeProject` replaces the temporary full overlay; residual P16 optional cross-imports use conditional files/adapters; Storybook/OpenAPI remain stubs; CLI remains P19. Verified: generator unit + integration matrix; typecheck for bare/minimal/public-web/enterprise/saas/full/partial; lint + production build for minimal/full; playground rematerialize typecheck/lint.

---

## Milestone 5 — CLI Engineering (`v0.5.0`)

### P19 — Create CLI & Interactive Setup
- **Phase identifier:** `P19`
- **Objective:** Build `packages/create-next-foundation` command-line UX supporting interactive `@clack/prompts` flows and non-interactive CI flags.
- **Scope:** `Commander.js` CLI contract (`[dir]`, `--template`, `--features`, `--pm`, `--yes`, `--dry-run`, `--skip-install`, `--skip-git`, `--help`, `--version`), `@clack/prompts` wizard, TTY/CI detection, standardized exit codes (`0`, `1`, `2`, `3`, `4`, `130`), and package manager user-agent detection.
- **Dependencies:** `P18`
- **Expected deliverables:** `packages/create-next-foundation` CLI binary, help/error formatting, interactive & non-interactive CLI unit tests.
- **Acceptance criteria:** Never hangs in non-TTY CI environments; `Ctrl+C` exits `130` cleanly; `--dry-run` prints accurate plan with zero disk writes.
- **Expected branch:** `feat/p19-create-cli`
- **Explicit out-of-scope items:** Day-2 `add`/`generate`/`doctor` commands (`next-foundation-cli`).
- **Status:** Completed
- **Delivery notes:** Implemented on `feat/p19-create-cli`. Resolves profiles/modules via generator-core, emits a typed `GenerationRequest` for P20, and prints dry-run plans through `composeProject({ dryRun: true })` with zero writes. Storybook/OpenAPI remain non-selectable. Filesystem scaffolding, package install, and git init remain P20.

### P20 — Project Generator & Installer
- **Phase identifier:** `P20`
- **Objective:** Wire `create-next-foundation` end-to-end with bundled versioned assets, package manager adapters (`pnpm`, `npm`, `yarn`, `bun`), git initialization, and atomic failure cleanup.
- **Scope:** Bundled template/module asset packaging (`prepack` + `_gitignore` handling), `PackageManagerAdapter` execution, `--skip-install` / offline support, path traversal prevention, non-empty directory protection, and failure cleanup.
- **Dependencies:** `P19`
- **Expected deliverables:** End-to-end working `create-next-foundation` package, tarball asset bundling pipeline, offline & failure-recovery tests.
- **Acceptance criteria:** `create-next-foundation` scaffolds runnable Next.js apps offline (with `--skip-install` or warm cache) without touching GitHub; cleans up partial directory on install error without ever deleting pre-existing user files.
- **Expected branch:** `feat/p20-project-generator`
- **Explicit out-of-scope items:** In-place mutation of existing projects (`next-foundation-cli`).
- **Status:** Completed
- **Delivery notes:** Implemented on `feat/p20-project-generator`. Assets sync into `packages/generator-core/assets` on build/prepack with `.gitignore` → `_gitignore`; runtime restores ignore names and resolves roots from the package (cwd/monorepo-independent). Generation uses existing `composeProject` staging + atomic rename; install failures preserve the published tree and print recovery steps (never delete pre-existing user files; non-empty targets rejected). Verified: create-cli + generator unit/integration tests; packed tarball compose outside the monorepo; minimal (pnpm) and public-web (npm) generated apps build.

### P21 — Development CLI & Module Installer
- **Phase identifier:** `P21`
- **Objective:** Implement `packages/next-foundation-cli` with idempotent day-2 module installation (`add <module>`), user-modification detection, and atomic rollback.
- **Scope:** `next-foundation-cli` binary setup, `next-foundation.json` reader/validator, `add <modules...>` command, SHA-256 managed-file collision protection, interactive diff/skip/abort handling, and snapshot rollback on mid-flight error.
- **Dependencies:** `P20`
- **Expected deliverables:** `packages/next-foundation-cli` with working `add` command, idempotency tests, modified-file preservation tests, rollback tests.
- **Acceptance criteria:** Re-running `add auth` is an idempotent no-op (`exit 0`); user-edited files are never overwritten silently; simulated install error restores exact prior working tree.
- **Expected branch:** `feat/p21-dev-cli`
- **Explicit out-of-scope items:** `generate` schematics and `doctor` diagnostics (delivered in P22).
- **Status:** Completed
- **Delivery notes:** Implemented on `feat/p21-dev-cli`. `planModuleAdd` / `applyModuleAdd` in generator-core reuse composition synthesis, `resolveModules({ alreadyInstalled })`, package-manager adapters, and bundled assets. CLI supports `add` (multi-module, `--dry-run` / `--yes` / `--skip-install` / `--pm`) and `list`; Storybook/OpenAPI rejected; `generate`/`doctor` deferred with exit `2`. Managed-file SHA mismatches abort with exit `3`; install failures restore the prior tree. Verified: `quality-fixtures/generator-add-modules.test.mjs`, `quality-fixtures/dev-cli.test.mjs` (including packed tarball outside the monorepo).

### P22 — Code Generators & Doctor
- **Phase identifier:** `P22`
- **Objective:** Implement `next-foundation-cli generate` (`feature`, `component`, `hook`, `service`) and `next-foundation-cli doctor` project health diagnostics.
- **Scope:** `generators/*` schematics adapting output to installed modules (`query`, `api`, `testing`), naming normalization & path sandboxing, and `doctor` command checking `next-foundation.json`, required module files/deps, env schema parity, TS strictness, and import boundaries (`--json` + human output).
- **Dependencies:** `P21`
- **Expected deliverables:** `generators/{feature,component,hook,service}`, `doctor` subcommand, integration tests generating code into minimal/saas/enterprise apps and verifying `tsc` + `eslint`.
- **Acceptance criteria:** Every generated artifact adheres strictly to naming, barrel, and RSC conventions and compiles/lints with zero warnings; `doctor` accurately flags broken configs with `exit 2`.
- **Expected branch:** `feat/p22-code-generators-doctor`
- **Explicit out-of-scope items:** Cross-OS CI matrix and npm registry publishing.
- **Status:** Completed
- **Delivery notes:** Implemented on `feat/p22-code-generators` (task branch; roadmap expected `feat/p22-code-generators-doctor`). Extended schematics also cover `store`, `schema`, `query`, and `page`. `planGenerate` / `applyGenerate` + `runDoctor` in generator-core; CLI `generate`/`g` and `doctor` (`--json`). Safety: naming validation, path sandboxing, never overwrite, module gates (`zustand`/`query`), no env secret printing, lightweight doctor (no auto-fix). Verified: `quality-fixtures/generator-codegen.test.mjs`, `generator-doctor.test.mjs`, `dev-cli.test.mjs` (including packed CLI outside the monorepo); representative generated apps typecheck/lint.

---

## Milestone 6 — Release & Distribution (`v1.0.0`)

### P23 — CLI Integration & Compatibility Tests
- **Phase identifier:** `P23`
- **Objective:** Execute comprehensive end-to-end compatibility matrices across operating systems (`ubuntu`, `macos`, `windows`), Node.js LTS versions, and package managers (`pnpm`, `npm`, `yarn`, `bun`).
- **Scope:** Multi-OS GitHub Actions matrix testing packed `.tgz` tarballs (`npm pack`) identically to real `npx` consumers, verifying profile creation, `add`, `generate`, `doctor`, `--dry-run`, offline mode, and failure/rollback paths.
- **Dependencies:** `P22`
- **Expected deliverables:** Cross-platform CI integration workflow, tarball smoke harness, fixes for any OS path/line-ending/spawn edge cases discovered.
- **Acceptance criteria:** Packed CLI tarballs pass full creation, build, test, and day-2 mutation suites across Linux, macOS, and Windows.
- **Expected branch:** `test/p23-cli-integration-tests`
- **Explicit out-of-scope items:** Public npm registry publishing.
- **Status:** Completed
- **Delivery notes:** Implemented on `test/p23-cli-integration` (task branch name). Harness packs `generator-core` / `create-next-foundation` / `next-foundation-cli`, installs outside the monorepo, and runs risk-tiered suites (`package` / `offline` / `smoke` / `full` / `pm`). CI workflow `.github/workflows/cli-compatibility.yml` covers Ubuntu Node 24 full + offline, Node 26 smoke, npm/yarn pm cells, macOS smoke, Windows npm smoke. Docs: [cli-compatibility.md](../guides/cli-compatibility.md). Bun remains adapter-covered without a required CI cell; Yarn Berry PnP excluded.

### P24 — Documentation & Production Audit
- **Phase identifier:** `P24`
- **Objective:** Finalize user-facing documentation, onboarding guides, architecture/ADR updates reflecting empirical P1–P23 learnings, and conduct a security, accessibility, and license audit.
- **Scope:** Update `README.md` from "planned" to verified `v1.0.0` usage, complete module/CLI reference guides, audit dependency licenses & vulnerabilities, verify tarball `files` allowlists, and verify zero runtime coupling in generated apps.
- **Dependencies:** `P23`
- **Expected deliverables:** Production-ready `README.md` & `docs/guides/*`, finalized ADRs, security/license/tarball audit checklist report.
- **Acceptance criteria:** All docs match actual CLI flags and file layouts 1:1; `npm pack --dry-run` shows zero leaked internal files; `pnpm audit` shows zero unaddressed high/critical vulnerabilities.
- **Expected branch:** `docs/p24-docs-production-audit`
- **Explicit out-of-scope items:** New product features or unscheduled modules.
- **Status:** Completed
- **Delivery notes:** Implemented on `docs/p24-production-audit` (task branch name). MIT license + ADR-0027; package `license`/`repository` metadata; README + CLI reference + module catalog + troubleshooting + CONTRIBUTING/SECURITY/CHANGELOG/open-source; fixed `next-foundation-cli` subcommand `--help`; checklist [p24-release-readiness.md](../audits/p24-release-readiness.md). Reused P23 evidence; targeted pack/audit/help verification only. P25 blockers: npm ownership, clear `private`, release workflow/provenance.

### P25 — NPM Publishing & Automated Releases
- **Phase identifier:** `P25`
- **Objective:** Verify npm scope/package ownership, configure automated Changesets release workflows with provenance, and prepare the `v1.0.0` public release pipeline.
- **Scope:** Verify `@next-foundation` scope and CLI package names on npm, finalize Changesets fixed-group configuration, create `.github/workflows/release.yml` (`Version Packages` PR + `npm publish --provenance` + GitHub Releases), and validate release dry-run.
- **Dependencies:** `P24`
- **Expected deliverables:** Verified npm package metadata (`repository`, `license`, `bin`, `engines`, `files`, `publishConfig`), automated release GitHub Action, release runbook.
- **Acceptance criteria:** `pnpm changeset status` and `pnpm -r publish --dry-run` succeed cleanly; CI release pipeline is ready for maintainer-approved `v1.0.0` cut.
- **Expected branch:** `chore/p25-npm-publishing-releases`
- **Explicit out-of-scope items:** Unapproved automatic publishing without maintainer merge of the release PR.
- **Status:** Completed (on `chore/p25-npm-release`; merge and first registry publish pending)
- **Delivery notes:** Implemented on `chore/p25-npm-release` (task branch name). Registry probes: unscoped CLIs and `@next-foundation/generator-core` available (404); `@next-foundation` org missing (**blocker**). Cleared `private` on three packages with `publishConfig.access/provenance`; kept `@next-foundation/config` private + Changesets-ignored. Release workflow uses changesets/action v2 select-mode/version/pack/publish with OIDC and Environment `npm-publish`. Docs: [release-strategy](../guides/release-strategy.md), [ADR-0028](../adr/0028-npm-trusted-publishing.md), [v1.0.0 draft notes](../releases/v1.0.0-draft.md), [p25 checklist](../audits/p25-release-pipeline.md). Validation via `pnpm validate:release` (no publish).
