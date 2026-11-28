# Next Foundation

> **Project Status — Active Development (`P2` Completed):** Next Foundation is in foundational development (**Milestone 1 — Engineering Foundation**). The pnpm workspace, four package stubs, the canonical Next.js 16 base template (`templates/base`), and a playground generated from it exist. All CLI commands, composable modules, and project profiles documented below represent **planned capabilities** scheduled across Phases `P3`–`P25`. The CLIs currently only support `--help` and `--version`. No npm packages have been published.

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
| `@next-foundation/generator-core` | `packages/generator-core` | Declarative module manifest resolver, deterministic config merger, and safe file engine | Stub library entry point |
| `@next-foundation/config` | `packages/shared-config` | Internal monorepo TypeScript, ESLint, Prettier, and Vitest configurations | Shared `tsconfig` presets only |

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
node scripts/materialize-playground.mjs   # generate apps/playground from templates/base
pnpm install --frozen-lockfile
```

Materialize with plain `node` **before** the first install: running a `pnpm` script first makes pnpm 12 install dependencies before the playground exists, which prunes the playground from `pnpm-lock.yaml` ([ADR-0012](./docs/adr/0012-generated-playground-from-base-template.md)).

### Scripts

| Command | Behavior |
| :--- | :--- |
| `pnpm dev` | Starts the playground with `next dev` on [http://localhost:3000](http://localhost:3000) |
| `pnpm build` | Builds every workspace package (`pnpm -r run build`): CLIs/libraries with `tsup`, the playground with `next build` |
| `pnpm typecheck` | Type-checks every workspace package (`tsc --noEmit`; the playground runs `next typegen && tsc --noEmit`) |
| `pnpm playground:materialize` | Re-generates `apps/playground` from `templates/base` (refuses to overwrite local edits; add `--force` to discard them) |
| `pnpm clean` | Removes each package's `dist/` output |
| `pnpm changeset` | Creates a Changesets entry (see [Release Strategy](./docs/guides/release-strategy.md)) |

`lint` and `test` scripts are introduced in the phases that add their tooling (P3+).

### Base template and playground

`templates/base` is the canonical Next.js application and the **only** place to author base application files. `apps/playground` is generated from it, ignored by Git, and disposable:

1. Edit files in `templates/base`.
2. Run `pnpm playground:materialize`, then `pnpm install` if the template's dependencies changed.
3. Run `pnpm dev`, `pnpm typecheck`, and `pnpm build`.

The materializer copies dotfiles, renames the package to `@next-foundation/playground`, skips `node_modules`, build output, and local `.env*` files, and stops with a list of files when the playground contains edits it would overwrite. See [ADR-0012](./docs/adr/0012-generated-playground-from-base-template.md).

| Template dependency | Version |
| :--- | :--- |
| `next` | `16.4.6` |
| `react`, `react-dom` | `19.3.1` |
| `typescript` (generated apps) | `^7.0.2` |
| `tailwindcss`, `@tailwindcss/postcss` | `^4.3.5` |
| `zod` | `^4.6.7` |
| `server-only` | `^0.0.1` |

Compatibility findings are recorded in [ADR-0004](./docs/adr/0004-server-first-nextjs-architecture.md#p2-compatibility-verification). Environment variable conventions (server-only vs `NEXT_PUBLIC_*`, all optional in the base template) are documented in [`templates/base/README.md`](./templates/base/README.md#environment-variables).

### Validate the standalone template

The template must install and build outside the monorepo. On macOS/Linux:

```bash
TMP_DIR="$(mktemp -d)"
cp -R templates/base/. "$TMP_DIR/app"
cd "$TMP_DIR/app"
grep -E 'workspace:|catalog:|@next-foundation/' package.json && echo "unexpected internal reference"
pnpm install
pnpm typecheck
pnpm build
PORT=3456 pnpm start &
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3456/          # 200
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3456/missing   # 404
kill %1
cd - && rm -rf "$TMP_DIR"
```

### Local CLI smoke tests

```bash
pnpm build
node packages/create-next-foundation/dist/cli.js --help
node packages/create-next-foundation/dist/cli.js --version
node packages/next-foundation-cli/dist/cli.js --help
node packages/next-foundation-cli/dist/cli.js --version
```

### Workspace packages

| Directory | Package | Responsibility |
| :--- | :--- | :--- |
| `packages/create-next-foundation` | `create-next-foundation` | Future project creation CLI (bin: `create-next-foundation`) |
| `packages/next-foundation-cli` | `next-foundation-cli` | Future module install / generators / doctor CLI (bin: `next-foundation-cli`) |
| `packages/generator-core` | `@next-foundation/generator-core` | Future shared generation engine (ESM + `.d.ts`) |
| `packages/shared-config` | `@next-foundation/config` | Shared `tsconfig.base.json` / `tsconfig.library.json` presets consumed by the other packages |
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
- [ADR Index (`ADR-0001` – `ADR-0011`)](./docs/adr/README.md)

### Engineering & Operational Guides
- [Application Engineering Standards](./docs/guides/engineering-standards.md)
- [Security & Authentication Standards](./docs/guides/security-standards.md)
- [Testing Strategy](./docs/guides/testing-strategy.md)
- [Git Workflow](./docs/guides/git-workflow.md)
- [Release Strategy](./docs/guides/release-strategy.md)

### Roadmap & AI Agent Governance
- [Master Roadmap (`P0` – `P25`)](./docs/roadmap/master-roadmap.md)
- [Phase Status Tracker](./docs/roadmap/phase-status.md)
- [AI Agent Instructions (`AGENTS.md`)](./AGENTS.md)
