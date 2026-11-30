# Testing Strategy

Next Foundation requires a two-tier testing strategy:

1. **Application Testing** — Standards and infrastructure generated inside Next Foundation applications (`modules/testing` and `apps/playground`).
2. **Ecosystem & Generator Verification** — Automated validation of the monorepo's module manifests, profile compositions, code generators, and CLI packages (`packages/*` and `tests/integration/`).

> **Early Validation Rule:** Module boundaries, unit tests, and compatibility smoke checks must begin during **Milestone 1–2 (P3–P9)**—not postponed until P13, P16, or P23.

---

## 1. Application Testing Pyramid (`modules/testing`)

### 1.1 Unit Tests (`Vitest`)
- **Target:** Pure domain functions, Zod validation schemas, RBAC permission evaluators, formatting helpers, URL/pagination parsers, and HTTP error normalizers.
- **Location:** Colocated next to the module under test (`user.schema.test.ts`, `permissions.test.ts`).
- **Principles:** Deterministic, zero network I/O, fast execution (<10ms per test).
- **Until Vitest arrives in P13:** form value parsing, field-error mapping, date and time-zone handling, file checks, and data table state (including real TanStack Table instances) run on the Node.js test runner (`quality-fixtures/forms-*.test.mjs`, `quality-fixtures/data-table-*.test.mjs`; `pnpm test:forms`, `pnpm test:data-table`; see the [Forms & Data Management Guide](./forms-data-management.md#3-testing)).

### 1.2 Component Tests (`Vitest` + `React Testing Library`)
- **Target:** Interactive Client Components, complex forms (`React Hook Form` + validation feedback), accessible dialogs/menus, and conditional UI states (loading, empty, error, populated).
- **Principles:**
  - Query elements the way assistive technologies and users perceive them (`getByRole`, `getByLabelText`, `getByText`)—avoid `data-testid` unless no semantic handle exists.
  - Use `@testing-library/user-event` rather than synthetic `fireEvent` to verify real focus and keyboard behavior.
  - Test observable behavior and accessibility attributes (`aria-invalid`, focus management), never internal React hook implementation details.

### 1.3 Integration Tests (Application Boundaries + `MSW`)
- **Target:** Feature slices combining UI components, `TanStack Query` caches, form submissions, and the `fetch` API layer.
- **Network Mocking:** Until MSW arrives in P13, the networking layer is tested with the Node.js test runner using an injected `fetch` and a local HTTP server (`quality-fixtures/api-*.test.mjs`, `pnpm test:api`; see the [API & Networking Guide](./api-networking.md#11-testing)). Mock external HTTP boundaries at the network layer using **Mock Service Worker (MSW)** (`msw/node` in Vitest, browser worker optional in Storybook/dev). Avoid mocking `global.fetch` or internal service functions manually when testing full feature flows, so request serialization, headers, AbortSignals, and Zod parsing execute realistically.

### 1.4 End-to-End Tests (`Playwright`)
- **Target:** Critical user journeys executed against a real Next.js server build (`next build && next start` in CI):
  - Public page rendering, metadata, and locale switching (`i18n` / `seo`)
  - Authentication sign-in, protected route redirection, and sign-out flows (`auth` / `rbac`)
  - Core form submission and error recovery (`forms`)
- **Principles:** Keep E2E suites lean, resilient, and isolated per browser context; do not duplicate exhaustive field-validation matrices already covered by fast unit/component tests.

### 1.5 Component Workshop (`modules/storybook`)
- **Target:** Design system primitives (`src/components/ui/`), shared composite components (`src/components/shared/`), and complex stateless states.
- **Checks:** Light/dark theme rendering and automated axe accessibility checks via `@storybook/addon-a11y`.

---

## 2. Ecosystem, Template & CLI Testing (`next-foundation` Monorepo)

Because Next Foundation generates projects for other engineers, broken templates or invalid module combinations are critical severity bugs.

### 2.1 Module Manifest & Graph Unit Tests (`packages/generator-core`)
- Validate every `modules/*/module.json` and `profiles/*.json` against strict Zod schemas.
- Assert DAG acyclicity, valid `requires`/`conflicts` references, POSIX path normalization, and aligned dependency versions across all modules.
- Verify idempotency (applying the same module plan twice yields zero diff) and determinism (permuting input module order yields identical output).

### 2.2 Generated Application & Module Combination Matrix (`tests/integration/`)
Automated integration suites instantiate projects in temporary directories **outside** the pnpm workspace root and verify that generated apps pass:
1. Dependency installation (`pnpm install --frozen-lockfile` / fresh lockfile resolution)
2. TypeScript check (`tsc --noEmit`)
3. Lint check (`eslint .`)
4. Generated unit tests (`vitest run`)
5. Production Next.js build (`next build`)

**Tested Combinations:**
- All four canonical profiles: `minimal`, `enterprise`, `saas`, `public-web`
- High-risk synergistic pairs and cross-cutting overlays:
  - `minimal` + `auth` + `rbac`
  - `minimal` + `api` + `query` + `openapi`
  - `minimal` + `i18n` + `seo`
  - `enterprise` + `storybook` + `monitoring` + `zustand`
- Post-creation mutations: starting from `minimal` and running `next-foundation-cli add auth`, `add query`, `generate feature users`, `doctor`.

### 2.3 CLI Failure, Security & Rollback Scenarios
Dedicated negative-path tests must verify:
- Non-empty directory rejection (`exit 3`)
- Pre-existing user-modified file protection (no silent overwrite; clean abort in `--non-interactive` mode)
- Simulated failure mid-installation triggers atomic rollback restoring `package.json`, `next-foundation.json`, and removing partially written files
- Path traversal input rejection (`../../etc/passwd`, absolute paths, invalid schematic names)
- Conflicting module flags and missing non-interactive arguments (`exit 2`)
- `--dry-run` leaves target filesystem untouched (verified via pre/post directory snapshot).
