# ADR-0026: Compose the playground from the minimal base and modules

## Status
Accepted in P16; composition engine completed in P18. Supersedes the base-only materialization and bootstrap steps in [ADR-0012](./0012-generated-playground-from-base-template.md); its add-only showcase overlay and drift protection still apply. The temporary `templates/integrations/full` overlay is retired.

## Context
The base must build and serve `/` without optional modules. Generated apps and the playground must support arbitrary selectable module sets without workspace or CLI runtime coupling.

## Decision
Keep one minimal application in `templates/base`. `@next-foundation/generator-core` `composeProject` stages selected module manifests in resolved order over that base, then synthesizes shared configuration:

- `package.json` dependencies/scripts
- `src/config/env.{server,client}.ts` and `.env.example`
- `next.config.ts`, `src/proxy.ts`, `src/providers/app-providers.tsx`
- `next-foundation.json` (module set + managed-file hashes)
- Optional `pnpm-workspace.yaml` / locale-aware `performance-budgets.json`

Residual optional cross-imports from P16 are resolved with conditional `has:<module>` files, local types, and no-op adapters (see below). Repository tooling (`scripts/compose-template.mjs`, playground materialization, standalone validation) calls the same engine. Storybook and OpenAPI remain non-selectable stubs.

## Alternatives considered
Copying the full application into a second template would duplicate module sources. Keeping a hand-maintained full overlay drifted from subset compositions.

## Consequences
Fresh checkouts install with the frozen lockfile, build generator-core, materialize the playground, and reinstall to link playground dependencies. Neither generated apps nor the playground depend on generator-core at runtime. Day-2 `next-foundation-cli add` (P21) reuses composition synthesis plus `planModuleAdd` / `applyModuleAdd` over the same staging primitives.

## P18 residual optional cross-imports — resolved

| Bridge | Resolution |
| :--- | :--- |
| `auth` → layouts / query / monitoring | Inline guard fallbacks; `auth-cache` + `auth-api-monitoring` no-op adapters overwritten with `has:query` / `has:monitoring` |
| `forms` → api | Generic `field-errors.ts`; ApiError mapper in `field-errors.api.ts` (`has:api`) |
| `data-table` → api | Local `SortDirection` in data-table state |
| `i18n` → ui/theme/query/seo/layouts/monitoring | Locale layout uses synthesized `AppProviders`; plain home page + `has:seo` / `has:theme` / `has:seo+theme` (compound) / `has:layouts` variants; `LanguageSwitcher` gated on `has:ui`; local request-id in locale proxy |
| `seo` → i18n / layouts pathname | `normalizePathname` in base `utils/pathname.ts`; default sitemap + `has:i18n` localized overwrite |
| `monitoring` → docker | `instrumentation.shutdown` no-op + `has:docker` overwrite |
| `testing` → auth / query | Base `render.tsx` + `has:query` / `has:auth` overwrites |
