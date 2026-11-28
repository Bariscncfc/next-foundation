# Next Foundation

> **Project Status — Active Development (`P0` Completed):** Next Foundation is currently in architectural and foundational development (**Milestone 1 — Engineering Foundation**). All CLI commands, composable modules, and project profiles documented below represent **planned capabilities** scheduled across Phases `P1`–`P25`. No npm packages have been published yet.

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

| Package *(Provisional Name)* | Workspace Path | Purpose |
| :--- | :--- | :--- |
| `create-next-foundation` | `packages/create-next-foundation` | Interactive & non-interactive greenfield project scaffolder |
| `next-foundation-cli` | `packages/next-foundation-cli` | Day-2 module installer (`add`), code generators (`generate`), and diagnostics (`doctor`) |
| `@next-foundation/generator-core` | `packages/generator-core` | Declarative module manifest resolver, deterministic config merger, and safe file engine |
| `@next-foundation/config` | `packages/shared-config` | Internal monorepo TypeScript, ESLint, Prettier, and Vitest configurations |

*(Package names and npm scope ownership will be verified prior to public release in Phase P25.)*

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
- [ADR Index (`ADR-0001` – `ADR-0010`)](./docs/adr/README.md)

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
