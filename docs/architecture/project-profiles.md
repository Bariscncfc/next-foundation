# Project Profiles

> **Status:** P17–P19 implemented — Zod-validated manifests in `profiles/{minimal,enterprise,saas,public-web}.json`, catalog loading, `resolveProfile`, and `composeProject` live in `@next-foundation/generator-core`. Unfinished `storybook` and `openapi` stubs are non-selectable. `create-next-foundation` exposes profile selection via `--template` / interactive prompts (P19); filesystem generation remains P20.

## 1. Design Philosophy

In Next Foundation, **profiles are declarative presets of module selections—not separate Next.js templates** ([ADR-0002](../adr/0002-single-base-template-and-composable-modules.md)).

Every profile starts from `templates/base` and activates a curated list of modules from `modules/`. Because profiles compile down to the exact same module system:

- Users can start with `--template minimal` and incrementally evolve into an `enterprise` architecture via `next-foundation-cli add <module>`.
- Users can customize any profile at creation time (`--template minimal --features auth,query,docker`).
- Security fixes and Next.js upgrades in `templates/base` or individual modules benefit all four profiles simultaneously.

Profile JSON never duplicates Next.js trees, dependency graphs, or module file lists—only module ids plus descriptive metadata. Module contracts stay in `modules/*/module.json`.

---

## 2. Profile Specifications

### 2.1 `minimal`

**Target Use Case:** Greenfield custom Next.js applications, internal prototypes with production guardrails, or senior engineers who want to hand-pick individual modules.

- **Included Foundation & Modules:**
  - `templates/base` — Next.js 16 (App Router), strict TypeScript, Tailwind CSS v4, validated env contracts (`src/config/env.server.ts`, `src/config/env.client.ts`), ESLint, Prettier, Husky + lint-staged.
  - `ui` — Core `shadcn/ui` primitives, `lucide-react`, `sonner`, design tokens.
  - `theme` — Light/dark/system theme support via `next-themes`.
  - *Implementation note:* `ui` and `theme` are P16 modules composed onto `templates/base`. A profile without `theme` stays valid: the base renders the light tokens ([Module System](./module-system.md#ui-and-theme-boundaries-implemented-in-p4)).
- **Characteristics:** Zero networking opinion, zero state library overhead, minimal install size, immediate server-first Next.js productivity.
- **Manifest:** `profiles/minimal.json` — `modules: [ui, theme]`; layout default `none`; indexing `noindex`.

### 2.2 `enterprise`

**Target Use Case:** Complex internal platforms, B2B administrative portals, operations consoles, and multi-team frontends requiring strict access control, rich data grids, and containerized deployment.

- **Included Foundation & Modules:**
  - Everything in `minimal` (`base`, `ui`, `theme`)
  - `layouts` — Responsive dashboard shell (collapsible sidebar, header, breadcrumbs, page containers)
  - `api` — Typed native `fetch` HTTP client with timeout, cancellation, and normalized error handling
  - `auth` — Backend-independent authentication adapter and session management boundaries
  - `rbac` — Role and permission guards across server routes/actions and UI elements
  - `query` — TanStack Query v5 client cache and SSR hydration helpers
  - `forms` — React Hook Form + Zod accessible form architecture
  - `data-table` — Server/client paginated, sortable, filterable data tables
  - `i18n` — `next-intl` multi-locale infrastructure
  - `testing` — Vitest, React Testing Library, Playwright, and MSW
  - `docker` — Multi-stage standalone production `Dockerfile` and healthcheck endpoint
- **Manifest:** `profiles/enterprise.json` — layout default `dashboard`; indexing `noindex`.

### 2.3 `saas`

**Target Use Case:** Customer-facing B2B/B2C software products combining public acquisition/SEO surfaces with authenticated application workspaces.

- **Included Foundation & Modules:**
  - Everything in `minimal` (`base`, `ui`, `theme`)
  - `layouts` — Marketing shell + authenticated workspace shell
  - `api` — Typed native `fetch` HTTP client
  - `auth` — Backend-independent authentication adapter
  - `rbac` — Authorization and permission checks for workspace access control
  - `query` — TanStack Query v5
  - `forms` — React Hook Form + Zod validation
  - `i18n` — `next-intl` localization
  - `seo` — Metadata utilities, sitemap, robots, and structured data foundation for public/marketing routes
  - `testing` — Vitest, React Testing Library, Playwright, and MSW

> **Scope Boundary for `saas`:** Billing integrations (e.g., Stripe), multi-tenant organization switching, and subscription lifecycle management are **future extension candidates**—not mandatory implementations in the initial `v1.0.0` release. Keeping them out of the core profile prevents vendor lock-in to specific payment or multi-tenancy backends.

- **Manifest:** `profiles/saas.json` — layout default `mixed`; indexing `index`.

### 2.4 `public-web`

**Target Use Case:** Marketing websites, documentation/content portals, corporate properties, and SEO-critical localized storefronts where Core Web Vitals, crawlability, and minimal client JavaScript are paramount.

- **Included Foundation & Modules:**
  - Everything in `minimal` (`base`, `ui`, `theme`)
  - `layouts` — Public marketing header, footer, and content section shells
  - `i18n` — Localized routing (`/[locale]/...`), `hreflang` alternates, server-rendered translations
  - `seo` — Metadata builders, dynamic `sitemap.ts`, `robots.ts`, OpenGraph/Twitter card conventions, and JSON-LD structured data helpers
- **Manifest:** `profiles/public-web.json` — layout default `public`; indexing `index`.

---

## 3. Profile-to-Module Compatibility Matrix

Legend:
- **Included** — Installed automatically when selecting the profile (`profiles/<id>.json` → `modules`).
- **Optional** — Fully compatible; listed under `recommended` and/or selectable via include overrides (`--features`) or later via `next-foundation-cli add`.
- **Optional (Uncommon)** — Technically compatible and supported by the module engine, though rarely needed for the profile's primary use case.
- **Unavailable** — Module exists as a catalog stub but is excluded from every selectable profile until it ships real files (P17).

| Module | `minimal` | `enterprise` | `saas` | `public-web` | Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **`base` *(template)*** | **Included** | **Included** | **Included** | **Included** | Always present in every generated app |
| `ui` | **Included** | **Included** | **Included** | **Included** | Core UI primitives & tokens |
| `theme` | **Included** | **Included** | **Included** | **Included** | Dark/light/system mode support |
| `layouts` | Optional | **Included** | **Included** | **Included** | Layout variants adapt to profile/installed modules |
| `api` | Optional | **Included** | **Included** | Optional | Add to `public-web` when consuming external headless CMS/APIs |
| `auth` | Optional | **Included** | **Included** | Optional (Uncommon) | Backend-independent session & auth contract |
| `rbac` | Optional | **Included** | **Included** | Optional (Uncommon) | Requires `auth` (`rbac` auto-resolves `auth` if added) |
| `query` | Optional | **Included** | **Included** | Optional (Uncommon) | Requires `api`; avoided in `public-web` unless client polling/mutations exist |
| `zustand` | Optional | Optional | Optional | Optional (Uncommon) | Opt-in across all profiles per "avoid global state unless justified" |
| `forms` | Optional | **Included** | **Included** | Optional | Common add-on for `public-web` lead-capture/contact forms |
| `data-table` | Optional | **Included** | Optional | Optional (Uncommon) | Common add-on for `saas` admin/reporting views |
| `i18n` | Optional | **Included** | **Included** | **Included** | Coordinates with `seo` when both are installed |
| `seo` | Optional | Optional (Uncommon) | **Included** | **Included** | Internal enterprise apps typically use `noindex` rather than public sitemaps |
| `testing` | Optional | **Included** | **Included** | Optional | Strongly recommended for production `minimal` and `public-web` apps |
| `storybook` | Unavailable | Unavailable | Unavailable | Unavailable | P16 stub — non-selectable until Storybook files ship |
| `openapi` | Unavailable | Unavailable | Unavailable | Unavailable | P16 stub — non-selectable until OpenAPI codegen ships |
| `monitoring` | Optional | Optional | Optional | Optional | OpenTelemetry + optional Sentry adapter |
| `docker` | Optional | **Included** | Optional | Optional | Self-hosted / Kubernetes / container registry deployments |

Shipped `recommended` lists (not auto-installed): `minimal` → api, auth, docker, forms, i18n, layouts, testing; `enterprise` → monitoring, zustand; `saas` → data-table, docker, monitoring, zustand; `public-web` → api, forms, testing.

---

## 4. Profile Resolution Rules

Implemented by `resolveProfile` in `@next-foundation/generator-core` (P17):

1. **Profile Expansion:** Selecting `--template <profile>` loads `profiles/<profile>.json` into an initial module set $M_{\text{profile}}$ (`modules`).
2. **Additive Overrides:** Passing `--features a,b` (API: `include`) computes $M_{\text{requested}} = (M_{\text{profile}} \cup \{a, b\}) \setminus M_{\text{exclude}}$, then delegates transitive `requires`, cycles, and conflicts to P16 `resolveModules` (for example, `--template minimal --features rbac` automatically includes `auth`, `api`, and `ui`).
3. **Exclusion Overrides:** Explicit excludes remove modules from the requested set. If a later `requires` edge pulls an excluded module back into the closure, resolution fails with `excluded-required` (for example, excluding `auth` from `enterprise` while `rbac` remains selected).
4. **Non-selectable stubs:** `storybook` and `openapi` are rejected in profile manifests and in include/exclude overrides (`non-selectable-module`).
5. **Determinism:** Include/exclude order does not affect `selected` or `installOrder` (lexicographic sorting before DAG resolution).
6. **Interactive Customization:** In interactive mode without `--yes` (P19), selecting a profile pre-checks its included modules and allows the engineer to toggle optional modules before generation begins.
