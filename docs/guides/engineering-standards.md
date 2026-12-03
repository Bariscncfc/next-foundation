# Application Engineering Standards

This guide establishes the mandatory coding and architectural standards for `templates/base`, all `modules/*`, `apps/playground`, and generated Next Foundation applications.

Security, authentication, and testing standards are detailed in companion guides:
- [Authentication & Authorization Guide](./authentication.md)
- [Security & Authentication Standards](./security-standards.md)
- [Testing Strategy](./testing-strategy.md)

---

## 1. TypeScript Standards

1. **Strict Compiler Mode:** `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, and `exactOptionalPropertyTypes` (verified against ecosystem types in P1/P2) are enforced.
2. **Ban Explicit `any`:** Never use `any`. Lint rules treat `@typescript-eslint/no-explicit-any` as an error.
3. **Prefer `unknown` at Trust Boundaries:** Parse untrusted inputs (`JSON.parse`, `fetch` payloads, `catch (error)`, webhook bodies, URL query strings) as `unknown` and narrow them via Zod schemas or type guards.
4. **Avoid Unnecessary Type Assertions:** Prefer type annotations (`const user: User = ...`), `satisfies` (`config satisfies Metadata`), and narrowing over `as SomeType`. Non-null assertions (`!`) require an inline justification or should be replaced with explicit checks.
5. **Model State with Discriminated Unions:** Represent mutually exclusive states explicitly (`{ status: "idle" } | { status: "success"; data: T } | { status: "error"; error: ApiError }`) rather than bags of optional booleans.
6. **Separate API DTOs from Domain Models:** Keep wire-format DTOs/schemas in `api/` or `schemas/` and transform them into clean domain types when wire representations contain backend-specific quirks.
7. **Single Source of Truth for Schema Types:** Derive static types from Zod schemas via `z.infer<typeof userSchema>` instead of maintaining duplicate manual `interface` declarations.

---

## 2. React & Next.js Standards

1. **Server Components by Default:** Every route, layout, and feature component starts as a Server Component ([ADR-0004](../adr/0004-server-first-nextjs-architecture.md)).
2. **Explicit Leaf Client Boundaries:** Add `"use client"` only to components requiring event handlers (`onClick`, `onChange`), React state/lifecycle hooks, or browser-only APIs. Compose Server Components inside Client Components via `children` or render slots rather than converting whole subtrees to client execution.
3. **Zero Sensitive Server Data in Client Props:** Never pass full server/database user records, session secrets, internal tokens, or unvalidated environment variables across RSC → Client Component serialization boundaries. Map server entities to minimal public view DTOs first.
4. **Intentional `Suspense` & Error Boundaries:**
   - Provide `error.tsx` and `not-found.tsx` at meaningful route segments plus `global-error.tsx` at the app root.
   - Wrap independent slow streaming subtrees in `<Suspense fallback={<Skeleton />}>` rather than blocking entire layouts unnecessarily, while avoiding excessive waterfall micro-boundaries.
5. **Complete UI States:** Every data-driven view must explicitly handle **loading**, **empty**, **error**, and **populated** states.
6. **Hydration Integrity:** Never read `window`, `localStorage`, `Date.now()`, or `Math.random()` directly during initial dual server/client render passes without hydration-safe guards or server-passed values.
7. **Explicit Caching & Revalidation Policies:**
   - Rely on Next.js 16's explicit caching model—do not assume implicit `fetch` caching.
   - Annotate cache lifetimes, cache tags (`revalidateTag`), or dynamic rendering intent explicitly per data-access function, and document revalidation triggers alongside mutations.
8. **Avoid Unnecessary `useEffect` and Premature Memoization:**
   - Never use `useEffect` to derive state from props/state, transform render data, or handle user events (compute inline during render or inside event handlers).
   - Introduce `useMemo` / `useCallback` only when referential stability is required by an external dependency or measured profiling justifies it.

---

## 3. API & Networking Standards

1. **Native `fetch` Foundation:** Use the lightweight typed `fetch` client in `src/lib/api/` (`serverApi` / `clientApi`; [ADR-0005](../adr/0005-native-fetch-networking.md), [ADR-0016](../adr/0016-native-fetch-http-client.md), [API & Networking Guide](./api-networking.md)) rather than heavy legacy HTTP wrappers.
2. **Typed Request & Response Contracts:** Every endpoint call specifies request input types and validates its response payload with a Zod `schema` (or types it via generated OpenAPI schemas). A bare generic (`get<User>()`) is only a compile-time promise and performs no validation.
3. **Consistent Normalized Error Model:** All HTTP/network failures normalize into a structured `ApiError` class/object containing `status`, `code`, `message`, optional field `details`, and `requestId`—never throwing raw strings or unparsed `Response` instances into UI layers.
4. **Request Cancellation & Timeouts:**
   - Support `AbortSignal` propagation on every request helper (forwarding TanStack Query's `signal` automatically).
   - Enforce a default whole-operation timeout (15 s, retries included) so hung upstream services do not stall server renders or client UIs indefinitely.
5. **Explicit Retry Policies (Safe Methods Only):**
   - **Never automatically retry unsafe/non-idempotent mutations** (`POST`, `PATCH`, `DELETE`) unless an explicit idempotency key strategy is active.
   - Limit automatic retries to transient network errors or `502`/`503`/`504`/`429` responses on idempotent `GET`/`HEAD` requests with bounded exponential backoff.
6. **Server vs Client Request Separation:**
   - Server-side callers (`*.server.ts` / RSC / Server Actions) talk directly to internal/upstream APIs with server credentials/cookies forwarded explicitly.
   - Client-side callers talk to public/CORS-configured APIs or Next.js BFF Route Handlers—never exposing internal service URLs or server API keys.
7. **Standardized Pagination Conventions:** Standardize cursor-based and offset-based pagination contracts (`PaginatedResponse<T>`, `PaginationParams`) so `data-table`, URL state, and `query` hooks interoperate seamlessly.
8. **OpenAPI Integration (`openapi` module):** When backends provide an OpenAPI 3.x specification, generate TypeScript definitions deterministically into a dedicated generated types file rather than hand-writing drifting DTOs.

---

## 4. State Management Standards

Classify every piece of state into exactly one owner ([ADR-0006](../adr/0006-server-and-client-state-separation.md)):

| State Category | Canonical Tool | Examples |
| :--- | :--- | :--- |
| **Server Render Data** | React Server Components | Initial page payloads, SEO content, authenticated layout context |
| **Client-Side Server State** | TanStack Query (`query` module) | Live polling, infinite scroll, optimistic client mutations, cross-component client cache |
| **URL / Navigation State** | Next.js `useSearchParams` / `router` | Table page/sort/filters, active tab, search query, shareable modal IDs |
| **Form State** | React Hook Form + Zod (`forms` module) | Dirty values, field validation errors, submission lifecycle |
| **Local UI State** | React `useState` / `useReducer` | Popover open/close, local input toggle, wizard step |
| **Shared Client UI State** | Zustand (`zustand` module) | Multi-panel workspace layout state, transient client-only selection cart |

- **Strict Anti-Pattern:** **Never copy or synchronize server/API query results into Zustand stores.** ESLint rejects TanStack Query and API-layer imports from stores.
- **Implementation conventions** (QueryClient defaults and retry ownership, request-scoped server clients, key factories, hydration, mutations, optimistic updates, Zustand SSR safety and persistence, URL helpers, error boundaries) are in the [State Management Guide](./state-management.md) and [ADR-0017](../adr/0017-tanstack-query-and-zustand-state-architecture.md).

---

## 5. UI, Design System & Accessibility Standards

1. **Design Tokens First:** Express colors, spacing, radii, typography, shadows, and z-indices via Tailwind CSS v4 `@theme` tokens and CSS variables—never scattered magic hex values.
2. **Semantic HTML:** Use native interactive and landmark elements (`<main>`, `<nav>`, `<header>`, `<section>`, `<button>`, `<a>`, `<dialog>`) before ARIA roles. Never attach `onClick` to a non-interactive `<div>` without proper button semantics.
3. **Accessibility Target — WCAG 2.2 Level AA:**
   - Minimum color contrast ratios (`4.5:1` normal text, `3:1` large text and UI controls) in **both** light and dark themes.
   - Complete keyboard operability (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, arrow keys for composite widgets).
   - Visible `:focus-visible` rings on all interactive elements and proper focus trapping/restoration in modals, drawers, and dialogs.
   - Minimum interactive target sizing (`24x24` CSS px per WCAG 2.2 SC 2.5.8; `44x44` recommended on touch viewports).
4. **Accessible Forms & Validation Feedback:**
   - Every form control has an associated `<label>` (or explicit `aria-label` when visually compact).
   - Validation errors link via `aria-describedby` and set `aria-invalid="true"`, announcing actionable remediation text rather than color changes alone.
5. **Responsive & Dark Mode Ready:** Build mobile-first responsive layouts (`320px` through desktop ultrawide) and verify every UI primitive under both light and dark tokens without hydration flash.
6. **Consistent Component Variants:** Define component variants declaratively (e.g., `class-variance-authority` / `cva`) and merge caller overrides cleanly via `cn()` (`clsx` + `tailwind-merge`).
7. **Template Design System (P4):** Use the semantic token utilities (`bg-primary`, `text-muted-foreground`, `border-input`, `text-success`, ...) instead of palette colors in components; import `cn` from `@/utils/cn`; keep `src/components/ui/` free of `next-themes` and app or feature imports; give icon-only buttons an `aria-label`; use toasts only for action outcomes. Token values must keep the contrast contract tested by `quality-fixtures/design-tokens.test.mjs`. Full guide: [Design System & Theme Guide](./design-system.md).

---

## 6. Performance Standards

1. **Server-First Zero-Bundle Default:** Keep data transformations, markdown/formatting libraries, and heavy validation schemas on the server whenever client interactivity does not need them.
2. **Image & Font Optimization:**
   - The base template uses the system font stack (no font downloads). When a custom typeface is adopted, load it via `next/font/local` (reproducible offline builds) with `display: "swap"` and zero layout shift. `next/font/google` is a lint error.
   - Render content images with `next/image`, explicit dimensions/aspect ratios, and `preload` (Next.js 16; replaces `priority`) reserved strictly for the above-the-fold LCP image.
3. **Justified Lazy Loading:** Use `next/dynamic` or `React.lazy` for heavy below-the-fold or interaction-gated client chunks (calendars, rich text editors, complex charts, command palettes)—not indiscriminately on small components. Date fields use `LazyCalendar`.
4. **Bundle Analysis & Budgets:**
   - `npm run analyze` runs `next analyze` (Turbopack's analyzer; `@next/bundle-analyzer` supports webpack only).
   - `npm run check:performance` (part of `check`) enforces `performance-budgets.json`: initial JavaScript per route, shared JavaScript, CSS, and routes that must stay static ([ADR-0022](../adr/0022-rendering-caching-and-performance-budgets.md)).
5. **Server Caching:** every server read chooses `cachePolicy.public` or `cachePolicy.noStore`; tenant and locale belong in the request, never only in tags; nothing personal enters the shared Data Cache. See the [Performance & Caching Guide](./performance-caching.md).
6. **Core Web Vitals Targets:** Architect templates and layouts to meet healthy CWV thresholds out of the box: **LCP ≤ 2.5s**, **INP ≤ 200ms**, **CLS ≤ 0.1**, verified with lab runs for regressions and field data (P14) for real values.

---

## 7. Code Quality Tooling

Quality is enforced by tools, not by review comments. Two toolchains exist, deliberately separate ([ADR-0013](../adr/0013-code-quality-toolchain-and-typescript-6-pin.md)):

| | Monorepo tooling | Standalone application tooling |
| :--- | :--- | :--- |
| Applies to | `packages/*`, `scripts/`, root config files | `templates/base`, the generated `apps/playground`, every generated project |
| ESLint | Root `eslint.config.mjs` composing `@next-foundation/config/eslint` | `templates/base/eslint.config.mjs` (self-contained) |
| Prettier | Root `prettier.config.mjs` → `@next-foundation/config/prettier` | `templates/base/prettier.config.mjs` (+ Tailwind class sorting) |
| Hooks | Root `.husky/`, `lint-staged.config.mjs`, `commitlint.config.mjs` | Same files, inside the template |
| Depends on workspace packages | Yes (`@next-foundation/config`) | **Never** |

The playground is not linted or formatted by the root tooling (that would check the same code twice); it is validated through its own scripts, which are the template's scripts.

### Scripts

| Root command | Behavior |
| :--- | :--- |
| `pnpm lint` | ESLint over the workspace (`eslint .`), then over the template through the playground (`--max-warnings 0`) |
| `pnpm lint:fix` | Same scopes with `--fix` |
| `pnpm format` / `pnpm format:check` | Prettier write / check over the workspace and the template (through the playground) |
| `pnpm typecheck` | `tsc --noEmit` per package; the playground runs `next typegen && tsc --noEmit` |
| `pnpm check:architecture` | Workspace dependency direction + fixture suites (template boundaries, workspace imports, Commitlint) + `pnpm test:api` + `pnpm test:state` + `pnpm test:auth` + `pnpm test:forms` + `pnpm test:data-table` + `pnpm test:i18n` + `pnpm test:seo` + `pnpm test:security` |
| `pnpm test:api` / `pnpm test:state` / `pnpm test:auth` | Focused Node-runner contract and security suites for networking (`P6`), state (`P7`), and authentication/RBAC (`P8`) |
| `pnpm test:forms` / `pnpm test:data-table` | Focused Node-runner suites for form values, field-error mapping, uploads, and guards, and for table modes, pagination, URL state, and selection (`P9`) |
| `pnpm test:i18n` / `pnpm test:seo` | Focused Node-runner suites for catalogs, locale routing/Proxy, validation, and SEO URLs/indexing/metadata/JSON-LD (`P10`) |
| `pnpm test:security` | Focused Node-runner suite for security headers and CSP (both modes, Proxy nonce plumbing), safe errors, Problem Details, redaction, XSS/redirect/CSRF vectors, and structure rules (`P11`) |
| `pnpm audit:deps` | `pnpm audit --audit-level=high` (network required; also runs in the CI job "Security scans") |
| `pnpm build` / `pnpm smoke:cli` | Production builds, then CLI `--help`/`--version` smoke tests |
| `pnpm check` | `format:check` → `lint` → `check:architecture` → `typecheck` → `build` → `smoke:cli`; stops at the first failure |
| `pnpm validate:standalone` | Installs a copy of the template outside the repository and runs every gate and hook scenario (network required; not part of `check`) |

`lint:template`, `format:check`, and the other template-scoped commands need the playground: run `pnpm playground:materialize` and `pnpm install` first (they fail loudly otherwise). Standalone apps have `lint`, `lint:fix`, `format`, `format:check`, `typecheck`, `build`, and `check` (`format:check` → `lint` → `typecheck` → `build`). There is no `test` script until the testing infrastructure exists.

### ESLint

- **Flat config only.** The ESLint CLI is used directly; `next lint` does not exist in Next.js 16.
- **Next.js application rules:** `eslint-config-next` (React, React Hooks, Next.js, Core Web Vitals, accessibility subset, TypeScript). `react-hooks/rules-of-hooks`, `exhaustive-deps`, and the accessibility rules are errors.
- **Type-aware TypeScript rules** (typescript-eslint `recommendedTypeChecked` through `parserOptions.projectService`): `no-explicit-any`, `no-unused-vars` (underscore-prefixed names ignored), `no-floating-promises`, `no-misused-promises`, `await-thenable`, `no-unnecessary-type-assertion`, `no-non-null-assertion`, `consistent-type-imports`, `only-throw-error`, `prefer-promise-reject-errors`, `use-unknown-in-catch-callback-variable`, and the `no-unsafe-*` family. They apply to TypeScript source only; `.js`/`.mjs` config files are linted without type information. TypeScript itself keeps checking types; no rule duplicates a compiler check.
- **Severity:** violations are errors. Warnings are not used as a signal; the `lint` scripts pass `--max-warnings 0`, so inherited warnings also fail.
- **Documented exceptions:** `@typescript-eslint/require-await` is off in the template because Next.js requires `async` route handlers, Server Actions, and Server Components without `await`. Any other suppression needs an inline justification next to the disable comment. Never disable a rule globally to make existing code pass.
- **Architecture rules:** see [Automated Enforcement](../architecture/application-architecture.md#automated-enforcement-p3).

### Imports

`simple-import-sort` is the only import sorter. Groups, separated by one blank line: (1) side-effect imports (their relative order is preserved), (2) `node:` built-ins, (3) external packages, (4) the `@/` alias, (5) relative imports, (6) stylesheets (`*.css`). `import type` statements sort inside their group next to value imports from the same source. Use `import type` for type-only imports (`consistent-type-imports`). Do not add barrel files.

### Formatting

Prettier owns formatting; ESLint only disables conflicting rules (`eslint-config-prettier`, last in the config) and never runs Prettier. Conventions: double quotes (matches documented examples and existing code), semicolons, 2 spaces, trailing commas everywhere, LF line endings, print width 100, final newline (also in `.editorconfig`). The template additionally sorts Tailwind CSS v4 classes (`prettier-plugin-tailwindcss`, `cn`/`clsx`/`cva` calls included). Markdown, lockfiles, build output, and generated files are not formatted.

### Git hooks and commit messages

Hooks are a convenience; **CI runs every check independently** ([Git Workflow](./git-workflow.md#4-ci-quality-gates)).

- **`pre-commit`:** `lint-staged` runs ESLint (`--fix --max-warnings 0`) and Prettier on staged files only. It does not type-check or build, and it preserves unstaged changes. In the monorepo, staged `templates/base` files are formatted with the playground's Prettier setup (the template's plugins live there); template ESLint runs in `pnpm lint` and CI.
- **`commit-msg`:** Commitlint validates [Conventional Commits](./git-workflow.md#2-commit-message-conventions) (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `ci`, `build`, `style`, `revert`; header ≤ 72 characters).
- **Lifecycle:** `npm|pnpm|yarn install` runs `prepare` → `scripts/prepare-hooks.mjs` → Husky. The script never fails an install: it skips silently with `HUSKY=0` or `CI`, and prints a one-line reason when there is no `.git` directory, no `git` binary, or Husky is not installed (for example `--omit=dev`). After `git init`, run `npm run prepare` (or reinstall) to enable hooks. Bypass for a single command with `HUSKY=0 git commit ...`.
- Hook files are plain `sh` scripts in `.husky/`; Husky puts `node_modules/.bin` on `PATH`, so they work with any package manager.

### Editor setup

`.editorconfig` and `.vscode/settings.json` / `extensions.json` (ESLint, Prettier, Tailwind CSS IntelliSense, EditorConfig) are provided in the monorepo and in the template: Prettier as default formatter with format on save, ESLint fixes on save, the workspace TypeScript SDK, and LF endings. No machine-specific paths or personal preferences.

### Resolving common failures

| Symptom | Fix |
| :--- | :--- |
| `boundaries/dependencies`: no policy allowing dependencies from `X` to `Y` | Import through the allowed layer or the feature's `index.ts`; compose features in `src/app/`; promote a minimal shared contract. Do not disable the rule. |
| `import/no-cycle` | Move the shared symbol to a lower layer or a `types/` module; use `import type` for type-only references. |
| `local/no-server-imports-in-client` | Fetch on the server and pass serializable props, or move the logic into a Server Action. |
| `@typescript-eslint/no-floating-promises` | `await` the promise, return it, `.catch()` it, or mark intent with `void promise`. |
| `@typescript-eslint/no-misused-promises` | Do not pass async functions where `void` callbacks or conditions are expected; wrap in a handler that calls `void fn()` and handles errors. |
| `@typescript-eslint/no-unsafe-*` | Parse untrusted data as `unknown` and narrow with Zod or a type guard instead of using `any`. |
| `no-restricted-imports`: `cn` package (after `shadcn add`) | Change the import to `@/utils/cn` and remove the `cn` dependency ([Design System Guide §3](./design-system.md#3-adding-a-component)). |
| `no-restricted-imports`: `next-themes` in `src/components/ui/` | Style with semantic tokens (they follow the active theme) or accept a prop; read the theme in `components/shared` or app code. |
| `simple-import-sort/imports` / formatting | `pnpm lint:fix` and `pnpm format`. |
| Hook did not run | Hooks need a Git repository: run `npm run prepare`; check `git config core.hooksPath` and that `HUSKY=0` is not set. |
| `pnpm lint:template` finds no project | Run `pnpm playground:materialize && pnpm install`. |

### Known limitations

Static analysis cannot prove architecture: see the [limitations list](../architecture/application-architecture.md#automated-enforcement-p3). The TypeScript and ESLint version constraints and the conditions for moving to TypeScript 7 and ESLint 10 are in [ADR-0013](../adr/0013-code-quality-toolchain-and-typescript-6-pin.md).
