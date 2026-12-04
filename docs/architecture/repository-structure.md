# Repository Architecture

> **Scope Note:** This document defines the **target** monorepo layout for Next Foundation. Directories and packages are introduced incrementally according to the [Master Roadmap](../roadmap/master-roadmap.md). Empty placeholder directories are intentionally omitted.
>
> **Implemented as of P2:** root workspace configuration, `.changeset/`, `.github/workflows/ci.yml`, the four `packages/*` workspaces (minimal stubs), the canonical `templates/base` Next.js application, `scripts/materialize-playground.mjs`, and the generated (Git-ignored) `apps/playground` workspace package ([ADR-0012](../adr/0012-generated-playground-from-base-template.md)). P3 added `quality-fixtures/` and the quality scripts; P4 added `playground-overlay/` (playground-only routes, [ADR-0014](../adr/0014-design-tokens-shadcn-and-theming.md)); P5 added the layout showcase to it. P16 added `modules/`; P17 added `profiles/`. `generators/` and `tests/` are created in the phase that first gives them content. Only `apps/*` and `packages/*` are workspace globs; `templates/`, `modules/`, `profiles/`, and `generators/` are asset directories and are never treated as workspace packages unless they contain real package definitions.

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
├── playground-overlay/
├── profiles/
├── modules/
├── generators/
├── tests/
│   ├── integration/
│   └── fixtures/
├── scripts/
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
  - An internal Next.js sandbox application used during foundation development (P2–P15) to type-check, test, and preview base template primitives, UI components, layouts, networking, authentication adapters, and modules in a live running app.
  - **Generated, not authored (since P2):** materialized from `templates/base` by `scripts/materialize-playground.mjs` and ignored by Git. Its dependencies are still recorded in the root `pnpm-lock.yaml` (importer `apps/playground`). Edits made directly in the playground are disposable; lasting changes go into `templates/base` ([ADR-0012](../adr/0012-generated-playground-from-base-template.md)).
  - **Playground-only files (since P4):** `playground-overlay/` is copied on top of the template during materialization (for example, the `/design-system` showcase). The overlay may only add files; a path that also exists in `templates/base` stops the materializer. Overlay files are tracked in the same manifest and never reach generated apps.
  - Package name `@next-foundation/playground`; `private`, never published to npm.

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
  - Shared internal engineering configurations consumed across monorepo packages: base `tsconfig` presets, ESLint flat-config building blocks (`@next-foundation/config/eslint`: `nodeConfig`, `workspaceBoundaries`, `importHygiene`), and shared Prettier options (`@next-foundation/config/prettier`). Vitest presets arrive with the testing phase.
  - **Dependency rule:** configuration only. It must not depend on any implementation package (enforced by ESLint and `scripts/check-workspace-deps.mjs`).
  - **Constraint:** Generated user applications receive standalone, self-contained config files (`tsconfig.json`, `eslint.config.mjs`, `prettier.config.mjs`) so they do not depend on `@next-foundation/config` unless a team explicitly chooses to adopt it. By default, generated apps have zero dependency on `@next-foundation/config`.

### `templates/`

- **`templates/base/`**
  - The single canonical minimal Next.js 16 App Router base template ([ADR-0002](../adr/0002-single-base-template-and-composable-modules.md)).
  - Contains core routing shell (`src/app/layout.tsx`, `src/app/page.tsx`, loading/error/not-found boundaries), strict self-contained `tsconfig.json`, Tailwind CSS v4 base stylesheet, Zod environment contracts, `.env.example`, and `.gitignore`. Since P3 it also contains its own self-contained quality tooling (`eslint.config.mjs`, `prettier.config.mjs`, `.prettierignore`, `.editorconfig`, `.vscode/`, `.husky/`, `lint-staged.config.mjs`, `commitlint.config.mjs`, `scripts/prepare-hooks.mjs`). Since P4 it contains the design system: `components.json`, `src/components/ui/`, `src/components/shared/theme-switcher.tsx`, `src/providers/theme-provider.tsx`, `src/utils/cn.ts`, and the tokens in `src/styles/globals.css` ([Design System Guide](../guides/design-system.md)). Since P5 it contains the layout shells in `src/components/layouts/`, shared content, feedback, and navigation components in `src/components/shared/`, and the navigation contract in `src/types/navigation.ts` and `src/utils/navigation.ts` ([Layouts Guide](../guides/layouts.md)).
  - Contains no optional infrastructure (no auth, no i18n, no query client, no Docker).
  - **Ownership rules:** it is the single source of truth for base application files; it is not a workspace package and is never installed in place; it must stay installable on its own (no `workspace:*`/`catalog:` specifiers, no `@next-foundation/*` dependencies, no paths outside its own directory). Contents are documented in [Generated Application Architecture](./application-architecture.md#base-template-contents-implemented-in-p2-design-system-added-in-p4-layouts-added-in-p5).

### `scripts/`

- Internal, dependency-free Node.js maintenance scripts for the repository (never published).
- **`scripts/compose-template.mjs`** — stages `templates/base` alone (`minimal`) or base + all modules + `templates/integrations/full` (`full`) using `@next-foundation/generator-core` (see [ADR-0026](../adr/0026-p16-composed-playground.md)). Not the general-purpose P18 merger.
- **`scripts/materialize-playground.mjs`** — generates `apps/playground` from a full composition plus the add-only `playground-overlay/` (see [ADR-0012](../adr/0012-generated-playground-from-base-template.md), [ADR-0026](../adr/0026-p16-composed-playground.md)).
- **`scripts/check-workspace-deps.mjs`** — validates the dependency direction between workspace packages and that the template stays standalone.
- **`scripts/smoke-cli.mjs`** — runs the built CLIs' `--help`, `--version`, and unknown-option paths.
- **`scripts/validate-standalone-template.mjs`** — composes the full template (and a minimal smoke), installs outside the repository, and runs quality gates, production checks, and hook scenarios (network required).
- **`scripts/prepare-hooks.mjs`** — the root `prepare` lifecycle: installs Husky hooks and never fails installation.

### `quality-fixtures/`

- Tests for the quality tooling itself, run by `pnpm check:architecture` (`node --test`). `cases/` holds intentionally invalid and valid inputs that declare their expected ESLint outcome in a `// expect:` header; they are excluded from repository linting and formatting and never mix with production source. `design-tokens.test.mjs` (P4) checks the WCAG contrast of the template's design tokens.

### `playground-overlay/`

- Playground-only application files (P4: `src/app/design-system/`; P5: `src/app/showcase/`), layered onto `apps/playground` by the materializer and never copied into generated apps. Add-only: it cannot replace template files. Linted and formatted through the playground with the template's tooling, not by the monorepo configuration.

### `profiles/`

- Declarative JSON profile definitions (`minimal.json`, `enterprise.json`, `saas.json`, `public-web.json`) validated by `@next-foundation/generator-core` (P17).
- Each profile specifies included module identifiers, recommended add-ons, and metadata (`targetUseCase`, `layoutDefault`, `indexingDefault`). Profiles never duplicate module file trees or dependency graphs (see [Project Profiles](./project-profiles.md)).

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

- **`.github/`** — GitHub Actions CI/release workflows, Dependabot (`dependabot.yml`), and `.github/pull_request_template.md`. Generated apps also receive CI/Dependabot templates from `templates/base/.github/` (see [Deployment Guide](../guides/deployment.md)).
- **`.changeset/`** — Changesets configuration and pending release notes ([Release Strategy](../guides/release-strategy.md)).
- **`.cursor/`** — Cursor IDE rules: always-on `project.mdc` points at `AGENTS.md`; scoped rules (e.g. `application-architecture.mdc`, `security.mdc`) load by path glob.
- **`AGENTS.md`** — Canonical instructions, safety guardrails, and selective documentation loading index for all AI coding agents.
- **`CLAUDE.md`** — Thin Claude Code entrypoint referencing `AGENTS.md`.
- **`pnpm-workspace.yaml`** — Declares workspace globs (`apps/*`, `packages/*`), the shared dev-tooling `catalog:` (`typescript` pinned exactly, `tsup`, ESLint, typescript-eslint, Prettier, Husky, lint-staged, Commitlint, ...), and the dependency build-script policy (`allowBuilds`).
- **`package.json`** — Private monorepo root manifest with pinned `packageManager`, `engines`, and workspace scripts: `build`, `typecheck`, `clean`, `changeset` (P1), `dev` and `playground:materialize` (P2), and the P3 quality scripts (`lint`, `lint:fix`, `format`, `format:check`, `check:architecture`, `smoke:cli`, `validate:standalone`, `check`). `test` is added with the testing infrastructure, not as a placeholder.
- **`eslint.config.mjs`, `prettier.config.mjs`, `.prettierignore`, `lint-staged.config.mjs`, `commitlint.config.mjs`, `.husky/`, `.vscode/`** — Monorepo quality tooling (P3). It does not lint or format `templates/base`, `playground-overlay`, or `apps/playground`; those use the template's own tooling (see [Engineering Standards](../guides/engineering-standards.md#7-code-quality-tooling)).
- **`.node-version`, `.npmrc`, `.editorconfig`** — Node.js version pin, strict engine enforcement, and editor defaults. Toolchain choices are recorded in [ADR-0011](../adr/0011-workspace-toolchain-baseline.md) and [ADR-0013](../adr/0013-code-quality-toolchain-and-typescript-6-pin.md).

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

0. **P1/P2 status:** the graph above is the permitted direction, not a set of existing edges. `apps/playground` (P2) depends on no workspace package. No package imports `@next-foundation/generator-core` yet, so no internal runtime dependency is declared; the only internal edge is `@next-foundation/config` consumed as a `workspace:*` `devDependency` (shared `tsconfig`) by the three other packages. `@next-foundation/config` depends on no workspace package. Edges are added with `workspace:*` when real imports appear.
1. `create-next-foundation` and `next-foundation-cli` **must not** depend on each other. Shared logic belongs in `@next-foundation/generator-core`.
2. `@next-foundation/generator-core` **must not** depend on Next.js, React, or UI runtime packages. It treats template files as structured text/AST/JSON artifacts.
3. `apps/playground` and `templates/base` **must not** import from `packages/generator-core`, `packages/create-next-foundation`, or `packages/next-foundation-cli`.
4. Template and module assets (`templates/`, `profiles/`, `modules/`, `generators/`) are packaged into versioned distribution artifacts during the CLI build/prepack step so published CLIs run deterministically offline or online without cloning the monorepo ([ADR-0009](../adr/0009-template-versioning-and-distribution.md)).
