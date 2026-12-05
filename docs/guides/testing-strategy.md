# Testing Strategy

Next Foundation uses a two-tier testing strategy:

1. **Application Testing** — Infrastructure generated inside applications from `templates/base` (future `modules/testing`).
2. **Ecosystem & Generator Verification** — Monorepo contract suites (`quality-fixtures/`), CLI smoke checks, and (from P16+) module/profile composition tests.

> **Early Validation Rule:** Module boundaries and focused Node.js contract tests started in Milestone 1–2. P13 adds the application Vitest/RTL/MSW/Playwright harness without replacing those suites.

---

## 1. Application Testing Pyramid

### 1.1 Unit Tests (`Vitest`)

- **Target:** Pure domain helpers (permissions, locale paths, safe error normalization, parsers).
- **Location:** Colocated `*.test.ts` next to the module under test.
- **Principles:** Deterministic, no live network, fast.
- **Monorepo contract suites remain:** `quality-fixtures/*.test.mjs` (`pnpm test:api`, `test:auth`, `test:forms`, …) continue to guard template architecture. Do not migrate them wholesale into Vitest.

### 1.2 Component Tests (`Vitest` + React Testing Library)

- **Target:** Client guards, forms, and feedback UI.
- **Principles:**
  - Query the way users and assistive tech do (`getByRole`, `getByLabelText`).
  - Prefer `@testing-library/user-event` over `fireEvent`.
  - Assert observable behavior and a11y attributes, not hook internals.
- **Harness:** `renderWithProviders` in `src/test/render.tsx` supplies a fresh `QueryClient` and optional `AuthProvider` (with `strictMode` for remount regressions).

### 1.3 Integration Tests (MSW)

- **Target:** HTTP client CRUD, TanStack Query caching, auth cache isolation across identity changes.
- **Network mocking:** MSW (`msw/node`) via `src/test/msw/`. Prefer MSW over stubbing `global.fetch` so serialization, headers, and Zod parsing stay real.
- **Existing Node fixtures:** injected-fetch / local-server API tests in `quality-fixtures/api-*.test.mjs` stay as the deep networking contract.

### 1.4 End-to-End Tests (`Playwright`)

- **Target:** Lean critical journeys against `next build && next start`:
  - Locale redirects, localized home content, language switcher, localized 404
  - Default `noindex` and theme control presence
- Auth/form E2E against playground-only demos is out of scope for generated apps; cover those flows with Vitest/RTL/MSW instead.
- Chromium-only in CI (`E2E (Playwright)` job).

### 1.5 Coverage

- `pnpm test:coverage` enables V8 coverage (`text` / `html` / `lcov`).
- No arbitrary global percentage gates. Raise coverage by adding representative behavior tests, not by chasing numbers.

### 1.6 Component Workshop (`modules/storybook`)

- Deferred until modularization (P16). P13 does not add Storybook to generated applications.

---

## 2. Template layout

| Path | Role |
| :--- | :--- |
| `vitest.config.ts` | Vitest + React plugin, `@/` alias, coverage reporters |
| `playwright.config.ts` | Chromium E2E against production `next start` |
| `src/test/setup.ts` | jest-dom matchers, MSW lifecycle, `next/navigation` stub |
| `src/test/render.tsx` | `renderWithProviders` |
| `src/test/fixtures/` | Session/user fixtures |
| `src/test/msw/` | Handlers, in-memory fixtures, `setupServer` |
| `e2e/` | Playwright specs |

Scripts in generated apps: `test`, `test:watch`, `test:coverage`, `test:e2e`. `check` runs Vitest before the production build.

---

## 3. Monorepo commands

| Command | Purpose |
| :--- | :--- |
| `pnpm test` | Vitest in the materialized playground |
| `pnpm test:coverage` | Vitest with coverage |
| `pnpm test:e2e` | Playwright (requires build + browser install) |
| `pnpm test:testing` | Structure checks for the harness |
| `pnpm test:api` … `test:performance` | Existing Node contract suites (preserved) |
| `pnpm test:cli-integration` | Packed CLI offline/lifecycle/security contracts (P23) |
| `pnpm validate:cli-integration` | Risk-tier CLI compatibility harness (P23 CI) |
| `pnpm validate:standalone` | Includes harness structure checks and `pnpm test` in a standalone copy |

CI: Quality gates run contract suites + Vitest; a separate **E2E (Playwright)** job builds and runs Chromium specs.

---

## 4. Ecosystem, Template & CLI Testing

Module manifests, composition matrices, and CLI failure/rollback scenarios remain in `quality-fixtures/` and `tests/integration/` (P16–P22). **P23** adds packed-tarball integration:

| Command | Purpose |
| :--- | :--- |
| `pnpm test:cli-integration` | Offline pack/lifecycle/security contracts (`quality-fixtures/cli-integration.test.mjs`) |
| `pnpm validate:cli-integration` | Risk-tier harness (`package` / `offline` / `smoke` / `full` / `pm`) used by CI |

Cross-OS / Node / package-manager cells are documented in [CLI compatibility](./cli-compatibility.md). Generated apps must keep working as ordinary Next.js projects with **no playground or monorepo runtime dependency**.
