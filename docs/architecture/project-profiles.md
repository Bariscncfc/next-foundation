# Project Profiles

## 1. Design Philosophy

In Next Foundation, **profiles are declarative presets of module selections—not separate Next.js templates** ([ADR-0002](../adr/0002-single-base-template-and-composable-modules.md)).

Every profile starts from `templates/base` and activates a curated list of modules from `modules/`. Because profiles compile down to the exact same module system:

- Users can start with `--template minimal` and incrementally evolve into an `enterprise` architecture via `next-foundation-cli add <module>`.
- Users can customize any profile at creation time (`--template minimal --features auth,query,docker`).
- Security fixes and Next.js upgrades in `templates/base` or individual modules benefit all four profiles simultaneously.

---

## 2. Profile Specifications

### 2.1 `minimal`

**Target Use Case:** Greenfield custom Next.js applications, internal prototypes with production guardrails, or senior engineers who want to hand-pick individual modules.

- **Included Foundation & Modules:**
  - `templates/base` — Next.js 16 (App Router), strict TypeScript, Tailwind CSS v4, validated env contracts (`src/config/env.server.ts`, `src/config/env.client.ts`), ESLint, Prettier, Husky + lint-staged.
  - `ui` — Core `shadcn/ui` primitives, `lucide-react`, `sonner`, design tokens.
  - `theme` — Light/dark/system theme support via `next-themes`.
  - *Implementation note (P4):* `ui` and `theme` currently live in `templates/base` (26 primitives, OKLCH tokens, toaster, theme provider and switcher) and are extracted into modules in P16. A profile without `theme` stays valid: the base renders the light tokens ([Module System](./module-system.md#ui-and-theme-boundaries-implemented-in-p4)).
- **Characteristics:** Zero networking opinion, zero state library overhead, minimal install size, immediate server-first Next.js productivity.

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

### 2.4 `public-web`

**Target Use Case:** Marketing websites, documentation/content portals, corporate properties, and SEO-critical localized storefronts where Core Web Vitals, crawlability, and minimal client JavaScript are paramount.

- **Included Foundation & Modules:**
  - Everything in `minimal` (`base`, `ui`, `theme`)
  - `layouts` — Public marketing header, footer, and content section shells
  - `i18n` — Localized routing (`/[locale]/...`), `hreflang` alternates, server-rendered translations
  - `seo` — Metadata builders, dynamic `sitemap.ts`, `robots.ts`, OpenGraph/Twitter card conventions, and JSON-LD structured data helpers

---

## 3. Profile-to-Module Compatibility Matrix

Legend:
- **Included** — Installed automatically when selecting the profile.
- **Optional** — Fully compatible; selectable during interactive setup (`--features`) or later via `next-foundation-cli add`.
- **Optional (Uncommon)** — Technically compatible and supported by the module engine, though rarely needed for the profile's primary use case.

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
| `storybook` | Optional | Optional | Optional | Optional | Opt-in component workshop for design-system-heavy teams |
| `openapi` | Optional | Optional | Optional | Optional (Uncommon) | Requires `api`; ideal when backend publishes OpenAPI 3.x specs |
| `monitoring` | Optional | Optional | Optional | Optional | OpenTelemetry + optional Sentry adapter |
| `docker` | Optional | **Included** | Optional | Optional | Self-hosted / Kubernetes / container registry deployments |

---

## 4. Profile Resolution Rules

1. **Profile Expansion:** Selecting `--template <profile>` loads `profiles/<profile>.json` into an initial module set $M_{\text{profile}}$.
2. **Additive Overrides:** Passing `--features a,b` computes $M_{\text{selected}} = M_{\text{profile}} \cup \{a, b\}$, then runs transitive `requires` resolution (for example, `--template minimal --features rbac` automatically includes `auth` and `ui`).
3. **Interactive Customization:** In interactive mode without `--yes`, selecting a profile pre-checks its included modules and allows the engineer to toggle optional modules before generation begins.
