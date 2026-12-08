# Module Catalog

User-facing catalog of `modules/*/module.json` (version `0.4.0` manifests). Engine details: [Module System](../architecture/module-system.md). Profile presets: [Project Profiles](../architecture/project-profiles.md).

Install at create time (`--features`) or day-2 (`next-foundation-cli add <id>`).

---

## Selectable modules

| ID | Name | Requires | Ships |
| :--- | :--- | :--- | :--- |
| `ui` | UI primitives (shadcn/radix, `cn`, tokens) | — | Yes |
| `theme` | Light/dark/system (`next-themes`) | `ui` | Yes |
| `layouts` | App shells, nav, shared content/feedback | `ui` | Yes |
| `api` | Native `fetch` HTTP client, errors, retry | — | Yes |
| `auth` | Sessions, REST adapter, CSRF, `/login` + LoginForm, client guards | `ui`, `api` | Yes |
| `rbac` | Roles/permissions, server + client guards | `auth` | Yes |
| `query` | TanStack Query client + SSR helpers | `api` | Yes |
| `zustand` | Scoped Zustand stores | — | Yes |
| `forms` | RHF + Zod accessible fields | `ui` | Yes |
| `data-table` | TanStack Table + URL state | `ui` | Yes |
| `i18n` | `next-intl` locales (`en`/`tr`) | — | Yes |
| `seo` | Metadata, robots, sitemap, JSON-LD | — | Yes |
| `testing` | Vitest, RTL, MSW, Playwright | — | Yes |
| `monitoring` | Logger, optional OTel/Sentry/Web Vitals | `api` | Yes |
| `docker` | Standalone Dockerfile, Compose, `/api/health`, CI templates | — | Yes |

Guides for individual capabilities live under `docs/guides/` (authentication, api-networking, forms-data-management, i18n, seo, testing-strategy, observability, deployment, design-system, layouts, state-management, security-standards, performance-caching).

---

## Non-selectable stubs

| ID | Status |
| :--- | :--- |
| `storybook` | Manifest only — no files/packages; create/add reject |
| `openapi` | Manifest only — no files/packages; create/add reject |

---

## Profile inclusion (summary)

| Module | minimal | enterprise | saas | public-web |
| :--- | :---: | :---: | :---: | :---: |
| `ui`, `theme` | ● | ● | ● | ● |
| `layouts` | ○ | ● | ● | ● |
| `api`, `auth`, `rbac`, `query`, `forms` | ○ | ● | ● | ○\* |
| `data-table` | ○ | ● | ○ | ○ |
| `i18n` | ○ | ● | ● | ● |
| `seo` | ○ | ○ | ● | ● |
| `testing` | ○ | ● | ● | ○ |
| `docker` | ○ | ● | ○ | ○ |
| `monitoring`, `zustand` | ○ | ○ | ○ | ○ |

● included · ○ optional / recommended · \*`auth`/`rbac`/`query` uncommon on `public-web`

Recommended (not auto-installed): see [Project Profiles §3](../architecture/project-profiles.md#3-profile-to-module-compatibility-matrix).

---

## Runtime coupling

Generated apps must not depend on `create-next-foundation`, `next-foundation-cli`, or `@next-foundation/generator-core` at runtime. Composition writes ordinary app dependencies only (verified in create/generator fixtures and P23 packed suites).
