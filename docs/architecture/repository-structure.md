# Repository Architecture

> **Scope Note:** This document defines the **target** monorepo layout for Next Foundation. Directories and packages are introduced incrementally according to the [Master Roadmap](../roadmap/master-roadmap.md). Empty placeholder directories are intentionally omitted.
>
> **Implemented as of P1:** root workspace configuration, `.changeset/`, `.github/workflows/ci.yml`, and the four `packages/*` workspaces (minimal stubs). `apps/`, `templates/`, `profiles/`, `modules/`, `generators/`, and `tests/` do not exist yet and are created in the phase that first gives them content (`apps/playground` and `templates/base` in P2). Only `apps/*` and `packages/*` are workspace globs; `templates/`, `modules/`, `profiles/`, and `generators/` are asset directories and are never treated as workspace packages unless they contain real package definitions.

## 1. Target Monorepo Layout

```text
next-foundation/
├── apps/
│   └── playground/
├── packages/
│   ├── create-next-foundation/
│   ├── next-foundation-cli/
│   ├── generator-core/
│   └── shared-config/
├── templates/
│   └── base/
├── profiles/
├── modules/
├── generators/
├── tests/
│   ├── integration/
│   └── fixtures/
├── docs/
│   ├── architecture/
│   ├── adr/
│   ├── roadmap/
│   └── guides/
├── .github/
├── .changeset/
├── .cursor/
├── AGENTS.md
├── CLAUDE.md
├── pnpm-workspace.yaml
└── package.json
```

---

## 2. Directory & File Responsibilities

### `apps/`

- **`apps/playground/`**
  - An internal Next.js sandbox application used during foundation development (P2–P15) to author, type-check, test, and preview base template primitives, UI components, layouts, networking, authentication adapters, and modules in a live running app before or alongside extracting them into `templates/base` and `modules/`.
  - Never published to npm.

### `packages/`

- **`packages/create-next-foundation/`** *(npm: `create-next-foundation`)*
  - Public greenfield project bootstrapping CLI (`npx create-next-foundation@latest my-project`).
  - Handles interactive (`@clack/prompts`) and non-interactive CLI flag parsing, target directory validation, profile/module selection, and delegates generation to `@next-foundation/generator-core`.
- **`packages/next-foundation-cli/`** *(npm: `next-foundation-cli`)*
  - Public day-2 development CLI for existing Next Foundation projects.
  - Exposes `add <module>`, `generate <schematic> <name>`, and `doctor` commands. Reads project metadata (`next-foundation.json`) and invokes `@next-foundation/generator-core`.
- **`packages/generator-core/`** *(npm: `@next-foundation/generator-core`)*
  - Internal engine shared by both CLIs ([ADR-0008](../adr/0008-cli-and-generator-separation.md)).
  - Implements manifest schema validation, module DAG dependency resolution, conflict checking, file staging, deterministic config merging (`package.json`, `tsconfig.json`, `.env.example`, Next.js config, providers), path sandboxing, dry-run diff reporting, atomic rollback, and package manager execution adapters.
- **`packages/shared-config/`** *(npm: `@next-foundation/config`)*
  - Shared internal engineering configurations (base `tsconfig`, ESLint flat-config rules, Prettier rules, Vitest presets) consumed across monorepo packages.
  - **Constraint:** Generated user applications receive standalone, self-contained config files (`tsconfig.json`, `eslint.config.mjs`, `prettier.config.mjs`) so they do not depend on `@next-foundation/config` unless a team explicitly chooses to adopt it. By default, generated apps have zero dependency on `@next-foundation/config`.

### `templates/`

- **`templates/base/`**
  - The single canonical minimal Next.js 16 App Router base template ([ADR-0002](../adr/0002-single-base-template-and-composable-modules.md)).
  - Contains core routing shell (`src/app/layout.tsx`, `src/app/page.tsx`, error boundaries), strict `tsconfig.json`, Tailwind CSS v4 base stylesheet, environment validation scaffold, ESLint/Prettier setup, and `.gitignore`.
  - Contains no optional infrastructure (no auth, no i18n, no query client, no Docker).

### `profiles/`

- Declarative JSON/YAML profile definitions (`minimal.json`, `enterprise.json`, `saas.json`, `public-web.json`).
- Each profile specifies a default list of module identifiers, optional recommended add-ons, and profile-specific metadata (see [Project Profiles](./project-profiles.md)).

### `modules/`

- Self-contained composable capability packages (`modules/ui/`, `modules/auth/`, `modules/query/`, `modules/i18n/`, etc.).
- Each module directory contains a declarative `module.json` manifest plus its template files, config patches, and module-level tests (see [Module System](./module-system.md)).

### `generators/`

- Granular day-2 code generation schematics invoked by `next-foundation-cli generate` (`feature`, `component`, `hook`, `service`).
- Contains tokenized templates and manifest rules that respect the target project's installed modules (for example, generating a `feature` with TanStack Query hooks only if `query` is installed, or plain server/fetch modules otherwise).

### `tests/`

- **`tests/integration/`**
  - End-to-end ecosystem verification suites: instantiates projects across profiles and module permutations in isolated temporary directories, verifies file trees, runs `tsc --noEmit`, ESLint, unit tests, and production builds, and tests CLI failure/rollback paths.
- **`tests/fixtures/`**
  - Mock manifests, malformed project states, pre-populated user repositories (for conflict/overwrite protection tests), and expected snapshot outputs.

### `docs/`

- **`docs/architecture/`** — Canonical specifications for repository, application, module engine, profiles, and CLI design.
- **`docs/adr/`** — Numbered Architecture Decision Records capturing context, decisions, alternatives, and trade-offs.
- **`docs/roadmap/`** — Master 26-phase roadmap (`master-roadmap.md`) and live phase tracker (`phase-status.md`).
- **`docs/guides/`** — Actionable standards for engineering, security, testing, Git workflow, and release management.

### Tooling & Governance Root Files

- **`.github/`** — GitHub Actions CI/release workflows and `.github/pull_request_template.md`.
- **`.changeset/`** — Changesets configuration and pending release notes ([Release Strategy](../guides/release-strategy.md)).
- **`.cursor/`** — Cursor IDE rules (`.cursor/rules/project.mdc`) pointing to `AGENTS.md`.
- **`AGENTS.md`** — Canonical instructions and safety guardrails for all AI coding agents.
- **`CLAUDE.md`** — Concise Claude Code entrypoint referencing `AGENTS.md`.
- **`pnpm-workspace.yaml`** — Declares workspace globs (`apps/*`, `packages/*`), the shared dev-tooling `catalog:` (`typescript`, `tsup`, `@types/node`), and the dependency build-script policy (`allowBuilds`).
- **`package.json`** — Private monorepo root manifest with pinned `packageManager`, `engines`, and workspace scripts. In P1 only `build`, `typecheck`, `clean`, and `changeset` exist; `lint`, `test`, and similar scripts are added in the phase that introduces their tooling (P3+), not as placeholders.
- **`.node-version`, `.npmrc`, `.editorconfig`** — Node.js version pin, strict engine enforcement, and editor defaults. Toolchain choices are recorded in [ADR-0011](../adr/0011-workspace-toolchain-baseline.md).

---

## 3. Workspace Dependency Rules

To keep responsibilities clean and prevent circular workspace coupling, monorepo packages must obey a strict directed acyclic dependency graph:

```text
create-next-foundation ──┐
                         ├──► @next-foundation/generator-core
next-foundation-cli    ──┘               │
                                         ▼
                       (consumes versioned assets from)
                 templates/base + profiles/* + modules/* + generators/*
```

0. **P1 status:** the graph above is the permitted direction, not a set of existing edges. No package imports `@next-foundation/generator-core` yet, so no internal runtime dependency is declared; the only internal edge is `@next-foundation/config` consumed as a `workspace:*` `devDependency` (shared `tsconfig`) by the three other packages. `@next-foundation/config` depends on no workspace package. Edges are added with `workspace:*` when real imports appear.
1. `create-next-foundation` and `next-foundation-cli` **must not** depend on each other. Shared logic belongs in `@next-foundation/generator-core`.
2. `@next-foundation/generator-core` **must not** depend on Next.js, React, or UI runtime packages. It treats template files as structured text/AST/JSON artifacts.
3. `apps/playground` and `templates/base` **must not** import from `packages/generator-core`, `packages/create-next-foundation`, or `packages/next-foundation-cli`.
4. Template and module assets (`templates/`, `profiles/`, `modules/`, `generators/`) are packaged into versioned distribution artifacts during the CLI build/prepack step so published CLIs run deterministically offline or online without cloning the monorepo ([ADR-0009](../adr/0009-template-versioning-and-distribution.md)).
