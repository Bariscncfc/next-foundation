# ADR-0023: Application Testing Harness (Vitest, RTL, MSW, Playwright)

## Status

Accepted (Verified in P13)

## Context

P3–P12 proved template contracts with Node.js `node:test` fixtures under `quality-fixtures/`. Applications still lacked a generated Vitest/RTL/MSW/Playwright harness. P13 must add that harness without:

- migrating every existing fixture into Vitest,
- duplicating coverage,
- imposing arbitrary coverage thresholds,
- shipping Storybook or playground dependencies into generated apps.

## Decision

1. **Ship the harness in `templates/base`.** Vitest 5, Vite 7, `@vitejs/plugin-react`, jsdom, Testing Library, user-event, MSW 2, Playwright 1.55, and `@vitest/coverage-v8` are application `devDependencies`.
2. **Keep Node contract suites.** `quality-fixtures/**` and `pnpm test:*` remain the monorepo architecture gate; Vitest adds application-facing unit/component/integration coverage.
3. **Reusable utilities live under `src/test/`.** `renderWithProviders`, session fixtures, and MSW handlers/server are part of the generated app; ESLint boundary rules are relaxed only for `*.test.*`, `src/test/**`, and `e2e/**`.
4. **Coverage is reported, not gated.** `test:coverage` emits text/html/lcov with no percentage thresholds.
5. **E2E stays lean and production-backed.** Playwright runs Chromium against `next start` for locale routing and home/error smoke. Auth/form journeys that exist only in the playground stay in Vitest/RTL/MSW.
6. **Storybook is deferred** to modularization (P16 `modules/storybook`), not installed in generated apps in P13.
7. **CI and standalone validation** run Vitest; CI adds a dedicated Playwright job. Standalone validation asserts harness structure and `pnpm test`.

## Alternatives Considered

- **Replace all `quality-fixtures` with Vitest.** Rejected: those suites intentionally compile TypeScript, lint fixtures, and point at arbitrary template roots via env vars.
- **Add Storybook now.** Rejected for generated apps: large dependency surface, overlaps with RTL for behavior, and belongs in an optional module.
- **Global coverage thresholds.** Rejected: encourages weak tests and noise; representative behavior tests are preferred.
- **Mock `fetch` instead of MSW.** Rejected for feature/integration flows: bypasses client serialization and error normalization.

## Consequences

- Generated apps have `pnpm test` / `test:e2e` / `test:coverage` out of the box.
- Playwright browsers must be installed where E2E runs (`playwright install chromium`).
- Storybook acceptance from the original P13 sketch is an accepted deviation until P16.

## Trade-offs

- Two runners coexist (Node fixtures + Vitest). That is intentional: fixtures can point at arbitrary template roots and drive the TypeScript/ESLint compilers; Vitest owns React and MSW.
- E2E coverage of auth/forms is thinner in generated apps because those UIs are playground-only until product routes exist.
