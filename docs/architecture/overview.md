# Architecture Overview

> **Status:** Implemented through P25 release automation. CLIs and modules ship in-repo; public `v1.0.0` registry cut awaits maintainer npm/GitHub setup and approval. Core independence guarantee below remains normative.

## 1. Vision & Purpose

**Next Foundation** is a production-ready, modular Next.js development ecosystem designed for senior frontend engineers and teams. Rather than offering a rigid framework or a bloated kitchen-sink starter, Next Foundation provides:

1. **Canonical Next.js Base Template** — A minimal, strict, App Router-first foundation.
2. **Composable Modules** — Independently installable capabilities (authentication adapters, API networking, TanStack Query, RBAC, i18n, forms, data tables, testing, Docker, observability).
3. **Configurable Project Profiles** — Curated module presets (`minimal`, `enterprise`, `saas`, `public-web`) tailored to common application archetypes.
4. **Interactive Project Creation CLI** — Bootstrapping workflow (`create-next-foundation`) for deterministic project initialization.
5. **Day-2 Development CLI & Generators** — Tooling (`next-foundation-cli`) to install modules into existing projects, scaffold features/components/hooks/services, and run project health diagnostics (`doctor`).
6. **Engineering Standards & Quality Gates** — Opinionated conventions for security, accessibility, state separation, testing, and CI/CD.

### Target Use Cases

- **Enterprise Applications & Administrative Dashboards** — Data-dense workflows, role-based access control, complex forms, server/client data synchronization, and strict auditability.
- **SaaS Applications** — Authenticated multi-surface web apps combining public marketing/SEO entry points with rich interactive product workspaces.
- **SEO-Oriented Public Websites** — High-performance, localized, server-rendered properties with structured metadata, sitemaps, and minimal client JavaScript.
- **Minimal Custom Next.js Applications** — Lean greenfield projects starting with strict TypeScript, Tailwind CSS, and engineering guardrails without unused infrastructure.

---

## 2. Core Independence Guarantee

Generated applications **must remain standard, idiomatic, independently maintainable Next.js applications**:

- **Zero CLI Runtime Coupling:** Generated projects never import `@next-foundation/*` generator packages at runtime. Removing `next-foundation.json` or ceasing to use `next-foundation-cli` leaves a completely normal Next.js codebase.
- **Anti-Framework Mandate:** Next Foundation must **not** become a custom meta-framework built on top of Next.js. It does not wrap Next.js routing, invent custom lifecycle hooks, or hide App Router primitives (`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, Server Actions, Route Handlers).
- **Full Code Ownership:** Templates and modules generate readable, explicit TypeScript source files directly into the user's repository (following the same ownership philosophy as `shadcn/ui`).

---

## 3. Product Identity & Package Mapping

| Artifact | Workspace Directory | npm Package | Role |
| :--- | :--- | :--- | :--- |
| Repository | `/` | *(private root workspace)* | Monorepo orchestrating templates, modules, CLIs, and docs |
| Creation CLI | `packages/create-next-foundation` | `create-next-foundation` | Interactive & non-interactive greenfield project scaffolder |
| Development CLI | `packages/next-foundation-cli` | `next-foundation-cli` | Day-2 `add`, `generate`, `list`, `doctor` |
| Generator Engine | `packages/generator-core` | `@next-foundation/generator-core` | Manifests, composition, bundled assets, PM adapters |
| Shared Config | `packages/shared-config` | `@next-foundation/config` | Internal TypeScript, ESLint, and Prettier presets (not used by generated apps) |

> **Package Naming Note:** Public names are `create-next-foundation`, `next-foundation-cli`, and `@next-foundation/generator-core` ([Release Strategy](../guides/release-strategy.md), [ADR-0028](../adr/0028-npm-trusted-publishing.md)). The `@next-foundation` npm org must still be created before the first scoped publish. User CLI docs: [CLI Reference](../guides/cli-reference.md).

---

## 4. Non-Negotiable Architectural Principles

Every template, module, generator, and architectural decision in Next Foundation is governed by these principles:

1. **Prefer simplicity over unnecessary abstraction.** Write direct code; extract helpers only when duplication proves costly.
2. **Prefer composition over inheritance.** Compose React components, hooks, functions, and CLI modules through explicit contracts rather than class hierarchies or deep wrapper chains.
3. **Use feature-based application architecture.** Group domain code by business capability (`src/features/<domain>`) rather than scattering files exclusively by technical layer.
4. **Follow server-first Next.js architecture.** Leverage the App Router's server execution model for data fetching, authorization, and rendering before reaching for client execution.
5. **Use Server Components by default.** Every component is a React Server Component unless interactivity, browser APIs, or client hooks require otherwise.
6. **Introduce Client Components only when necessary.** Push `"use client"` boundaries as far down the component tree (toward leaf interactive elements) as practical.
7. **Keep server-only logic outside client bundles.** Enforce server boundaries using `server-only` guards, separated environment schemas, and explicit Data Access Layers.
8. **Avoid global state unless justified.** Prefer server rendering, URL search parameters, and colocated component state before introducing global stores.
9. **Separate server state from client state.** Remote asynchronous data belongs in Server Components or TanStack Query—never mirrored manually into Zustand.
10. **Keep business logic independent from UI components where practical.** Extract validation, transformations, permissions, and domain rules into pure TypeScript functions and schemas.
11. **Validate external data at trust boundaries.** Parse API responses, webhook payloads, form inputs, route params, and environment variables with Zod schemas.
12. **Avoid premature optimization.** Measure bundle size and rendering bottlenecks before introducing `useMemo`, `useCallback`, dynamic splits, or complex caching layers.
13. **Avoid vendor lock-in.** Use standard Web APIs (`fetch`, `Request`, `Response`, OpenTelemetry) and adapter interfaces for authentication, hosting, and monitoring.
14. **Avoid framework-specific abstractions that duplicate Next.js capabilities.** Use native Next.js routing, metadata APIs, caching primitives, and middleware directly.
15. **Keep generated applications independent from the generator runtime.** Never ship opaque runtime wrappers that lock users into Next Foundation tooling.
16. **Do not introduce dependencies without a documented purpose.** Every third-party package must justify its bundle weight, maintenance posture, and security footprint.
17. **Prefer explicit, readable code over clever abstractions.** Senior engineers should understand any generated file in seconds without tracing metaprogramming or magic conventions.

---

## 5. Technology Strategy

Dependencies are **opt-in by module**. A generated project installs only the packages required by the base template plus its selected modules.

### 5.1 Core Application (`templates/base` + `ui`)

| Technology | Target Version / Mode | Role | Inclusion |
| :--- | :--- | :--- | :--- |
| **Next.js** | `16.x` (App Router) | Full-stack React framework | Always (`base`) |
| **React & React DOM** | Compatible with selected Next.js `16.x` release | UI runtime (Server & Client Components) | Always (`base`) |
| **TypeScript** | Exactly `6.0.3` (`strict: true`) for generated apps and the monorepo; TypeScript 7 is a future conditional upgrade ([ADR-0013](../adr/0013-code-quality-toolchain-and-typescript-6-pin.md)) | Static type safety | Always (`base`) |
| **Tailwind CSS** | `v4` | CSS-first utility styling & design tokens | Always (`base`) |
| **shadcn/ui** | Compatible with Tailwind v4 / Radix primitives | Owned accessible UI component primitives | Core UI (`ui`) |
| **Lucide React** | Latest compatible | Tree-shakeable icon library | Core UI (`ui`) |
| **pnpm** | Workspace primary (`12.x`, pinned to `12.23.0` in this repository; see [ADR-0011](../adr/0011-workspace-toolchain-baseline.md)) | Monorepo & primary package manager | Ecosystem default |

### 5.2 Application Infrastructure (Module-Scoped)

| Technology | Module(s) | Role |
| :--- | :--- | :--- |
| **Native `fetch` HTTP Client** | `api` | Typed networking wrapper with timeout, cancellation, and normalized errors ([ADR-0005](../adr/0005-native-fetch-networking.md)) |
| **TanStack Query (v5)** | `query` | Client-side server state caching, background revalidation, optimistic mutations |
| **Zustand** | `zustand` | Scoped shared client UI state when React state/URL state is insufficient |
| **React Hook Form** | `forms` | Performant controlled/uncontrolled form state management |
| **Zod** | `base` (env) / `forms` / `api` | Runtime schema validation and static TypeScript type inference |
| **next-intl** | `i18n` | App Router-compatible internationalization (Server & Client Components, localized routing) |
| **next-themes** | `theme` | Flicker-free light/dark/system theme switching |
| **Sonner** | `ui` / `forms` | Accessible toast notifications |

### 5.3 Testing & Code Quality

| Technology | Module / Scope | Role |
| :--- | :--- | :--- |
| **ESLint & Prettier** | `base` | Static analysis (ESLint 9 flat config, typescript-eslint type-aware rules), architectural import boundary rules, deterministic formatting; Husky, lint-staged, and Commitlint enforce them locally ([ADR-0013](../adr/0013-code-quality-toolchain-and-typescript-6-pin.md)) |
| **Husky & lint-staged** | `base` (optional skip in CI) | Pre-commit quality gates |
| **Vitest & React Testing Library** | `testing` | Fast unit and behavioral component testing |
| **Playwright** | `testing` | Cross-browser end-to-end testing |
| **Mock Service Worker (MSW)** | `testing` | Network-level HTTP mocking across Node (Vitest) and browser environments |
| **Storybook** | `storybook` | Isolated component workshop, accessibility checks, and interactive documentation |

### 5.4 CLI & Distribution

| Technology | Package(s) | Role |
| :--- | :--- | :--- |
| **Node.js (LTS)** | All CLI/generator packages (`24.15.0` verified in P1; see [ADR-0011](../adr/0011-workspace-toolchain-baseline.md)) | Execution runtime |
| **Commander.js** | `create-next-foundation`, `next-foundation-cli` | Declarative argument parsing, subcommands, help generation |
| **@clack/prompts** | `create-next-foundation`, `next-foundation-cli` | Accessible terminal UI prompts |
| **pnpm Workspaces** | Root monorepo | Multi-package linking and task orchestration ([ADR-0001](../adr/0001-monorepo-and-pnpm-workspaces.md)) |
| **Changesets** | Root monorepo | Semantic versioning, changelogs, coordinated npm releases ([ADR-0010](../adr/0010-github-flow-and-release-strategy.md)) |

### 5.5 Production Infrastructure

| Technology | Module / Scope | Role |
| :--- | :--- | :--- |
| **Docker** | `docker` | Multi-stage standalone Next.js containerization (`.dockerignore`, `Dockerfile`, compose sample) |
| **GitHub Actions & GitLab CI** | Monorepo + generated CI templates | Automated lint, typecheck, test, build, and release pipelines |
| **OpenTelemetry** | `monitoring` | Vendor-neutral server tracing & instrumentation (`instrumentation.ts`) |
| **Sentry (Optional)** | `monitoring` (optional adapter) | Opt-in error tracking and source map integration |

---

## 6. Technology Compatibility Verification Process (P1 & P2)

During **P0**, no dependencies are installed or pinned, and unverified version pairings are treated as **architectural targets pending verification** rather than established facts.

Compatibility will be systematically verified before locking versions:

1. **Phase P1 (Monorepo & Workspace Setup):**
   - Verify active Node.js LTS (`>=20.x` / `22.x`) and `pnpm` workspace behavior.
   - Verify TypeScript compiler settings (`moduleResolution: "Bundler"`, strict flags) across workspace packages.
   - Verify Changesets and shared configuration package resolution.
2. **Phase P2 (Core Next.js Foundation):**
   - Install `next@16.x` in `templates/base` (and `apps/playground`) and inspect its peer dependency requirements for `react` and `react-dom` (e.g., React 19.x stable release aligned with Next.js 16).
   - Verify **Tailwind CSS v4** PostCSS/CSS-first configuration (`@import "tailwindcss";`) with Next.js 16 App Router and Turbopack/Webpack builds.
   - Verify **ESLint** flat config compatibility with `eslint-config-next` for Next.js 16.
   - Execute clean `pnpm build`, `pnpm start`, and `pnpm typecheck` smoke checks.
3. **Incremental Module Verification (P4–P15):**
   - Each module phase verifies peer compatibility against the locked Next.js 16 + React + Tailwind v4 baseline (specifically `shadcn/ui` Tailwind v4 CLI/primitives in P4, `next-intl` async request APIs in P10, Vitest/RTL React 19 testing compatibility in P13, and Storybook Next.js 16 integration in P13/P16).
   - If any library lags behind Next.js 16 or React 19 peer ranges, document the finding in an ADR update before introducing overrides or selecting an alternative.

---

## 7. Architecture Documentation Map

- [Repository Structure](./repository-structure.md) — Monorepo layout, package responsibilities, and workspace boundaries.
- [Application Architecture](./application-architecture.md) — Generated Next.js `src/` structure, feature encapsulation, and RSC/client rules.
- [Module System](./module-system.md) — Declarative module manifests, 9-step lifecycle, conflict detection, and rollback guarantees.
- [Project Profiles](./project-profiles.md) — `minimal`, `enterprise`, `saas`, and `public-web` presets and compatibility matrix.
- [CLI Architecture](./cli-architecture.md) — `create-next-foundation` and `next-foundation-cli` contracts, exit codes, and asset distribution.
- [Architecture Decision Records](../adr/README.md) — Accepted architectural decisions and pending verification records.
