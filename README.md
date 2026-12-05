# Next Foundation

> **Project Status — Active Development (`P4` Completed):** Next Foundation is in foundational development (**Milestone 2 — Application Infrastructure**). The pnpm workspace, four package stubs, the canonical Next.js 16 base template (`templates/base`) with its design system and theming (shadcn/ui, semantic tokens, next-themes), a playground generated from it, and enforced code-quality tooling (ESLint, Prettier, Husky, Commitlint, CI) exist. All CLI commands, composable modules, and project profiles documented below represent **planned capabilities** scheduled across Phases `P5`–`P25`. The CLIs currently only support `--help` and `--version`. No npm packages have been published.

**Next Foundation** is a production-ready, modular Next.js development ecosystem engineered for senior frontend developers and teams.

Unlike rigid meta-frameworks or bloated kitchen-sink starters, Next Foundation combines a **canonical minimal Next.js 16 App Router base template** with **composable, opt-in modules**, **curated project profiles**, and **day-2 CLI code generators**—while guaranteeing that every generated project remains a **100% standard, independently maintainable Next.js application** with zero runtime dependency on our CLI.

---

## Target Use Cases

1. **Enterprise Applications & Administrative Dashboards** — Data-intensive consoles with dashboard shells, RBAC, TanStack Query, accessible forms, server/client data tables, testing, and Docker support.
2. **SaaS Applications** — Authenticated multi-surface web products pairing SEO-ready public pages with interactive product workspaces.
3. **SEO-Oriented Public Websites** — Fast, server-first localized properties with `next-intl`, structured metadata, dynamic sitemaps, robots rules, and minimal client JavaScript.
4. **Minimal Custom Next.js Applications** — Lean greenfield Next.js 16 + strict TypeScript + Tailwind CSS v4 projects free of unused abstractions.

---

## Planned Ecosystem Packages

| Package *(Provisional Name)* | Workspace Path | Purpose | Current state (P1) |
| :--- | :--- | :--- | :--- |
| `create-next-foundation` | `packages/create-next-foundation` | Interactive & non-interactive greenfield project scaffolder | Stub CLI (`--help`, `--version`) |
| `next-foundation-cli` | `packages/next-foundation-cli` | Day-2 module installer (`add`), code generators (`generate`), and diagnostics (`doctor`) | Stub CLI (`--help`, `--version`) |
| `@next-foundation/generator-core` | `packages/generator-core` | Module manifests, DAG resolution, profile resolution, thin file staging | P16–P17 engine; config merger in P18 |
| `@next-foundation/config` | `packages/shared-config` | Internal monorepo TypeScript, ESLint, Prettier, and Vitest configurations | Shared `tsconfig`, ESLint, and Prettier presets |

*(Package names and npm scope ownership will be verified prior to public release in Phase P25. All packages are currently `private`.)*

---

## Development Setup

### Prerequisites

| Tool | Version | Notes |
| :--- | :--- | :--- |
| Node.js | `24.15.0` (`.node-version`); `>=24.11.0` | Use a version manager that reads `.node-version` (nvm, fnm, mise, ...) |
| pnpm | `12.23.0` (`packageManager`) | Provision with Corepack: `corepack enable`. A globally installed pnpm 10 cannot auto-switch to pnpm 12 |

Rationale and compatibility findings: [ADR-0011](./docs/adr/0011-workspace-toolchain-baseline.md).

### Install (fresh clone)

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @next-foundation/generator-core build
node scripts/materialize-playground.mjs   # generate the all-modules playground
pnpm install --frozen-lockfile
```

The first frozen install bootstraps the generator without pruning the playground lockfile entry. The second links dependencies into the newly materialized app ([ADR-0026](./docs/adr/0026-p16-composed-playground.md)).

### Scripts

| Command | Behavior |
| :--- | :--- |
| `pnpm dev` | Starts the playground with `next dev` on [http://localhost:3000](http://localhost:3000) |
| `pnpm build` | Builds every workspace package (`pnpm -r run build`): CLIs/libraries with `tsup`, the playground with `next build` |
| `pnpm typecheck` | Type-checks every workspace package (`tsc --noEmit`; the playground runs `next typegen && tsc --noEmit`) |
| `pnpm lint` / `pnpm lint:fix` | ESLint over the workspace, then over the template through the playground (`--max-warnings 0`) |
| `pnpm format` / `pnpm format:check` | Prettier write / check over the workspace and the template (through the playground) |
| `pnpm check:architecture` | Workspace dependency direction plus the architecture, import, and Commitlint fixture suites |
| `pnpm smoke:cli` | Runs the built CLIs' `--help`, `--version`, and unknown-option paths (run `pnpm build` first) |
| `pnpm test:performance` | Cache policy, tag, revalidation, QueryClient, budget checker, and performance structure tests |
| `pnpm check:performance` | Checks the last playground build against `performance-budgets.playground.json` (initial JS per route, CSS, static routes) |
| `pnpm analyze` | Opens `next analyze` (Turbopack bundle analyzer) for the playground |
| `pnpm measure:vitals` | Lab Core Web Vitals (Lighthouse via `pnpm dlx`, Chrome required) against a production build; see [Performance & Caching](./docs/guides/performance-caching.md#7-core-web-vitals) |
| `pnpm check` | `format:check` → `lint` → `check:architecture` → `typecheck` → `build` → `check:performance` → `smoke:cli`; fails at the first failing gate |
| `pnpm validate:standalone` | Installs a copy of the template outside the repo and runs every gate and Git hook scenario (needs network) |
| `pnpm playground:materialize` | Re-generates `apps/playground` from the full module composition (refuses to overwrite local edits; add `--force` to discard them) |
| `pnpm clean` | Removes each package's `dist/` output |
| `pnpm changeset` | Creates a Changesets entry (see [Release Strategy](./docs/guides/release-strategy.md)) |

Template-scoped scripts (`lint`, `format*`, `test`) run in the playground, so materialize and install first.

### Code quality tooling

Two toolchains, intentionally separate: **monorepo tooling** (root `eslint.config.mjs`, `prettier.config.mjs`, Husky, lint-staged, Commitlint; shared presets in `@next-foundation/config`) and **standalone application tooling** that lives in `templates/base` and ships unchanged into the playground and generated apps (self-contained, no workspace dependencies). Rules, scripts, hook behavior, Conventional Commit validation, CI gates, troubleshooting, and known limitations: [Engineering Standards §7](./docs/guides/engineering-standards.md#7-code-quality-tooling), [Automated Enforcement](./docs/architecture/application-architecture.md#automated-enforcement-p3), [Git Workflow §4](./docs/guides/git-workflow.md#4-ci-quality-gates), and [ADR-0013](./docs/adr/0013-code-quality-toolchain-and-typescript-6-pin.md).

Husky installs the hooks during `pnpm install` (the root `prepare` script); it is skipped in CI, with `HUSKY=0`, and when there is no `.git` directory. Bypass once with `HUSKY=0 git commit ...`.

### Base template and playground

`templates/base` is the canonical Next.js application and the **only** place to author base application files. `apps/playground` is generated from it, ignored by Git, and disposable:

1. Edit core files in `templates/base` and optional files in `modules/<id>/files` (composition wiring is synthesized by generator-core).
2. Run `pnpm playground:materialize`, then `pnpm install` if the template's dependencies changed.
3. Run `pnpm dev`, or `pnpm check` for every quality gate.

For a standalone tree without showcases, run `node scripts/compose-template.mjs --bare|--minimal|--profile <id>|--modules a,b --out <empty-directory>` after building generator-core. `pnpm validate:standalone --minimal` installs, builds, and serves the minimal profile; without the flag it validates the full composition. Focused fixture suites compose fresh sources by default and use the playground's installed dependencies; `NEXT_FOUNDATION_API_TEMPLATE` selects an already-installed full standalone app instead.

The materializer copies dotfiles, renames the package to `@next-foundation/playground`, skips `node_modules`, build output, and local `.env*` files, and stops with a list of files when the playground contains edits it would overwrite. See [ADR-0012](./docs/adr/0012-generated-playground-from-base-template.md).

Playground-only files live in `playground-overlay/` and are layered on top of the template (add-only; never shipped to generated apps). The design system showcase is there: run `pnpm dev` and open [http://localhost:3000/design-system](http://localhost:3000/design-system) to see every token, primitive, toast, and overlay in light and dark mode. Tokens, theming, adding components, and accessibility conventions: [Design System & Theme Guide](./docs/guides/design-system.md).

| Template dependency | Version |
| :--- | :--- |
| `next` | `16.4.6` |
| `react`, `react-dom` | `19.3.1` |
| `typescript` (generated apps and monorepo) | `6.0.3` (exact; typescript-eslint supports `<6.1.0`, see [ADR-0013](./docs/adr/0013-code-quality-toolchain-and-typescript-6-pin.md)) |
| `eslint` | `^9.39.5` |
| `tailwindcss`, `@tailwindcss/postcss` | `^4.3.5` |
| `shadcn` (dev), `radix-ui` | `^4.23.1`, `^1.8.1` |
| `class-variance-authority`, `clsx`, `tailwind-merge` | `^0.7.1`, `^2.1.1`, `^3.7.1` |
| `lucide-react`, `sonner`, `next-themes` | `^1.82.0`, `^2.0.8`, `^0.4.6` |
| `zod` | `^4.6.7` |
| `server-only` | `^0.0.1` |

Compatibility findings are recorded in [ADR-0004](./docs/adr/0004-server-first-nextjs-architecture.md#p2-compatibility-verification). Environment variable conventions (server-only vs `NEXT_PUBLIC_*`, all optional in the base template) are documented in [`templates/base/README.md`](./templates/base/README.md#environment-variables).

### Validate the standalone template

The template must install, lint, type-check, build, and run its Git hooks outside the monorepo:

```bash
pnpm validate:standalone      # needs network access; takes about a minute
```

It copies `templates/base` to a temporary directory, installs from the npm registry, runs `format:check`, `lint`, `typecheck`, and `build`, starts the production server and checks the home page (and that the playground-only `/design-system` route is absent), verifies the shadcn/ui paths in `components.json`, proves that a valid feature import passes and a deliberately invalid one fails, checks for unpublished workspace dependencies and monorepo-relative paths, and exercises hook installation with no Git repository, no `git` binary, `CI`, `HUSKY=0`, and omitted dev dependencies, plus staged-file linting/formatting and Commitlint in a temporary Git repository.

### Local CLI smoke tests

```bash
pnpm build
pnpm smoke:cli
```

### Workspace packages

| Directory | Package | Responsibility |
| :--- | :--- | :--- |
| `packages/create-next-foundation` | `create-next-foundation` | Future project creation CLI (bin: `create-next-foundation`) |
| `packages/next-foundation-cli` | `next-foundation-cli` | Future module install / generators / doctor CLI (bin: `next-foundation-cli`) |
| `packages/generator-core` | `@next-foundation/generator-core` | Future shared generation engine (ESM + `.d.ts`) |
| `packages/shared-config` | `@next-foundation/config` | Shared `tsconfig` presets plus ESLint (`/eslint`) and Prettier (`/prettier`) presets consumed by the monorepo; never used by generated apps |
| `apps/playground` *(generated)* | `@next-foundation/playground` | Internal Next.js sandbox materialized from `templates/base`; not committed, never published |

`templates/base` is an asset directory, not a workspace package. See [Repository Architecture](./docs/architecture/repository-structure.md) for dependency rules.

---

## Planned CLI Experience

> *Note: The commands below illustrate the target public CLI contract defined in [CLI Architecture](./docs/architecture/cli-architecture.md) and are not yet published to npm.*

### Create a New Project

```bash
# Interactive setup wizard
npx create-next-foundation@latest my-project

# Non-interactive profile selection (minimal | enterprise | saas | public-web)
npx create-next-foundation my-project --template enterprise --pm pnpm

# Minimal foundation with custom composable modules
npx create-next-foundation my-project --template minimal --features auth,i18n,query,docker
```

### Evolve an Existing Project

```bash
# Install modules idempotently on day 2
npx next-foundation-cli add auth
npx next-foundation-cli add docker

# Scaffold conventions-compliant architectural slices
npx next-foundation-cli generate feature users
npx next-foundation-cli generate component ProductCard
npx next-foundation-cli generate hook useProducts
npx next-foundation-cli generate service productService

# Validate project health and architectural boundaries
npx next-foundation-cli doctor
```

---

## Documentation Index

### Architecture Specifications
- [Architecture Overview & Technology Strategy](./docs/architecture/overview.md)
- [Monorepo & Repository Structure](./docs/architecture/repository-structure.md)
- [Generated Application Architecture](./docs/architecture/application-architecture.md)
- [Modular Template System](./docs/architecture/module-system.md)
- [Project Profiles & Compatibility Matrix](./docs/architecture/project-profiles.md)
- [CLI Architecture](./docs/architecture/cli-architecture.md)

### Architecture Decision Records (ADRs)
- [ADR Index (`ADR-0001` – `ADR-0014`)](./docs/adr/README.md)

### Engineering & Operational Guides
- [Application Engineering Standards](./docs/guides/engineering-standards.md)
- [Design System & Theme Guide](./docs/guides/design-system.md)
- [API & Networking Guide](./docs/guides/api-networking.md)
- [Security & Authentication Standards](./docs/guides/security-standards.md)
- [Performance & Caching](./docs/guides/performance-caching.md)
- [Testing Strategy](./docs/guides/testing-strategy.md)
- [Git Workflow](./docs/guides/git-workflow.md)
- [Release Strategy](./docs/guides/release-strategy.md)

### Roadmap & AI Agent Governance
- [Master Roadmap (`P0` – `P25`)](./docs/roadmap/master-roadmap.md)
- [Phase Status Tracker](./docs/roadmap/phase-status.md)
- [AI Agent Instructions (`AGENTS.md`)](./AGENTS.md)
