# ADR-0026: Compose the playground from the minimal base and modules

## Status
Accepted in P16. Supersedes the base-only materialization and bootstrap steps in [ADR-0012](./0012-generated-playground-from-base-template.md); its add-only showcase overlay and drift protection still apply.

## Context
The base must build and serve `/` without optional modules. The playground and existing standalone checks exercise a localized application with all modules, but the general-purpose config merger is P18 work.

## Decision
Keep one minimal application in `templates/base`. Repository tooling uses the built generator to stage all module manifests, in resolved order, over that base. `templates/integrations/full` then supplies the shared configuration and entry points specific to this combination. The minimal home is omitted: the full proxy negotiates a locale and `[locale]/page.tsx` serves it. UI owns the full stylesheet. Only the playground adds `playground-overlay`, and only on unused paths.

## Alternatives considered
Copying the full application into a second template would duplicate the module sources. Synthesizing arbitrary combinations now would move the P18 config merger into this phase.

## Consequences
Fresh checkouts first install with the frozen lockfile and build generator-core, then materialize the playground and repeat the frozen install to link its dependencies. Focused fixtures test a composition without showcase files unless they explicitly opt into the overlay. Neither generated variant depends on generator-core at runtime.

## Trade-offs
The full integration's coupled configuration must be kept in sync as modules change. This is a repository validation target, not a new public project profile.

## P18 requirements — residual optional cross-imports

P16 keeps the **full** selection working via `templates/integrations/full` plus module file staging. The following optional cross-module imports remain in module sources and are **explicit P18 bridge work** (conditional files / config merges). They must not be treated as hard `requires` edges:

| Module source | Still imports (optional peer) | P18 bridge |
| :--- | :--- | :--- |
| `auth` (`auth-guard`, provider, server API) | `layouts` feedback UI; `@tanstack/react-query`; monitoring hooks | Guard fallbacks without layouts; query/auth provider order; monitoring enhance for auth API |
| `forms` (`field-errors`) | `api` error types | Split generic form errors from `ApiError` mapping (`has:api`) |
| `data-table` (`state`) | `api` pagination types | Local `SortDirection` or shared neutral type |
| `i18n` (locale layout/page, switcher, proxy, navigation) | `ui`, `theme`, `query`, `seo`, `layouts`, `monitoring` | Locale shell variants; condition switcher on `ui`; SEO/metadata bridges; request-id only with monitoring |
| `seo` (sitemap/urls, `seo.server`) | `i18n`, layouts pathname helper | Nonlocalized sitemap/OG; move `normalizePathname` out of layouts |
| `monitoring` (`instrumentation`) | `docker` graceful-shutdown | Register shutdown only when `docker` is selected |
| `testing` (`render.tsx`) | `auth`, `query` | Adapter wrappers keyed on selected modules |

Until those bridges land, subset compositions other than **minimal** and **full** are unsupported.
