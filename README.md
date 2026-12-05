# Next Foundation

> **Status:** P25 release pipeline is configured on `chore/p25-npm-release` (Trusted Publishing + Changesets). Packages are publishable at `0.0.0` until the approved **Version Packages** cut to `v1.0.0`. No registry publish has occurred yet.

**Next Foundation** is a modular Next.js ecosystem: a canonical App Router base template, composable modules, curated profiles, and day-2 CLIs. Every generated app is a **standard, independently maintainable Next.js application** with **zero runtime dependency** on Next Foundation packages.

---

## Quick start

Requires **Node.js `>=24.11.0`** (verified 24.15 / 26.x) and a package manager (`pnpm` recommended; `npm`, `yarn`, and `bun` are supported adapters).

```bash
# After the approved v1.0.0 publish:
npx create-next-foundation@latest my-app
cd my-app
pnpm dev
```

Until the first npm release, use the monorepo CLIs after `pnpm install` and `pnpm build`:

```bash
node packages/create-next-foundation/dist/cli.js my-app --template minimal --pm pnpm
cd my-app && pnpm dev
```

Non-interactive examples (flags match the live CLI):

```bash
create-next-foundation my-app --template enterprise --pm pnpm --yes
create-next-foundation my-app --template minimal --features auth,i18n,query,docker --yes
create-next-foundation my-app --template public-web --dry-run --yes
```

Day-2 (inside a generated project):

```bash
next-foundation-cli add auth rbac --yes
next-foundation-cli generate feature users
next-foundation-cli generate component ProductCard --client
next-foundation-cli doctor --json
next-foundation-cli list
```

Full flag tables: [CLI Reference](./docs/guides/cli-reference.md). Compatibility matrix: [CLI Compatibility](./docs/guides/cli-compatibility.md).

---

## Features

- Next.js 16 App Router base with strict TypeScript, Tailwind CSS v4, Zod, and security headers
- Composable modules (`ui`, `auth`, `query`, `forms`, `i18n`, `docker`, …) via declarative manifests
- Profiles: `minimal`, `enterprise`, `saas`, `public-web`
- `create-next-foundation` (greenfield) and `next-foundation-cli` (`add` / `generate` / `list` / `doctor`)
- Generated apps own their source — no `@next-foundation/*` runtime imports

### Unsupported / deferred

| Item | Status |
| :--- | :--- |
| `storybook`, `openapi` modules | Catalog stubs only — rejected by create/add |
| Public npm packages | Deferred to P25 (`private: true` today) |
| Bun in CI | Adapter covered; no required CI cell |
| Yarn Berry PnP | Unsupported; use `nodeLinker: node-modules` |
| Billing / multi-tenant org switching | Out of scope for `v1.0.0` SaaS profile |

---

## Profiles

| Profile | Best for | Included modules (high level) |
| :--- | :--- | :--- |
| `minimal` | Lean greenfield apps | `ui`, `theme` |
| `enterprise` | Admin consoles / B2B platforms | Auth, RBAC, query, forms, tables, i18n, testing, docker |
| `saas` | Public + authenticated product | Auth, RBAC, query, forms, i18n, seo, testing |
| `public-web` | Marketing / SEO sites | Layouts, i18n, seo |

Details: [Project Profiles](./docs/architecture/project-profiles.md), [Module Catalog](./docs/guides/module-catalog.md).

---

## Packages

| Package | Role | Publish target |
| :--- | :--- | :--- |
| `create-next-foundation` | Project scaffolder | Public (P25) |
| `next-foundation-cli` | Day-2 `add` / `generate` / `doctor` / `list` | Public (P25) |
| `@next-foundation/generator-core` | Manifests, composition, bundled assets | Public (P25) |
| `@next-foundation/config` | Internal monorepo ESLint/Prettier/tsconfig | Internal (`private`) |

npm scope/name ownership is verified in P25. License: **MIT** ([ADR-0027](./docs/adr/0027-mit-license-selection.md)).

---

## Monorepo development

| Tool | Version |
| :--- | :--- |
| Node.js | `24.15.0` (`.node-version`); engines `>=24.11.0` |
| pnpm | `12.23.0` (`packageManager`) via Corepack |

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @next-foundation/generator-core build
node scripts/materialize-playground.mjs
pnpm install --frozen-lockfile
pnpm check
```

| Command | Behavior |
| :--- | :--- |
| `pnpm dev` | Playground `next dev` |
| `pnpm check` | format → lint → architecture fixtures → tests → typecheck → build → budgets → CLI smoke |
| `pnpm validate:cli-integration` | Packed-tarball compatibility harness (P23) |
| `pnpm validate:standalone` | Outside-repo template gates (network) |
| `pnpm audit:deps` | `pnpm audit --audit-level=high` |

Edit `templates/base` and `modules/*/files`; regenerate the playground with `pnpm playground:materialize`. See [Repository Structure](./docs/architecture/repository-structure.md).

---

## Documentation

| Topic | Doc |
| :--- | :--- |
| Architecture overview | [overview.md](./docs/architecture/overview.md) |
| CLI reference | [cli-reference.md](./docs/guides/cli-reference.md) |
| Module catalog | [module-catalog.md](./docs/guides/module-catalog.md) |
| Deployment | [deployment.md](./docs/guides/deployment.md) |
| Troubleshooting | [troubleshooting.md](./docs/guides/troubleshooting.md) |
| Security standards | [security-standards.md](./docs/guides/security-standards.md) |
| Release readiness (P24) | [p24-release-readiness.md](./docs/audits/p24-release-readiness.md) |
| Contributing | [CONTRIBUTING.md](./CONTRIBUTING.md) |
| Security policy | [SECURITY.md](./SECURITY.md) |
| ADR index | [docs/adr/README.md](./docs/adr/README.md) |
| Roadmap | [phase-status.md](./docs/roadmap/phase-status.md) |

---

## License

[MIT](./LICENSE)
