# Application Engineering Standards

This guide establishes the mandatory coding and architectural standards for `templates/base`, all `modules/*`, `apps/playground`, and generated Next Foundation applications.

Security and testing standards are detailed in companion guides:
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

1. **Native `fetch` Foundation:** Use the lightweight typed `fetch` client in `src/lib/api/` ([ADR-0005](../adr/0005-native-fetch-networking.md)) rather than heavy legacy HTTP wrappers.
2. **Typed Request & Response Contracts:** Every endpoint call specifies request input types and validates (or types via generated OpenAPI schemas) its response payload.
3. **Consistent Normalized Error Model:** All HTTP/network failures normalize into a structured `ApiError` class/object containing `status`, `code`, `message`, optional field `details`, and `requestId`—never throwing raw strings or unparsed `Response` instances into UI layers.
4. **Request Cancellation & Timeouts:**
   - Support `AbortSignal` propagation on every request helper (forwarding TanStack Query's `signal` automatically).
   - Enforce sensible default request timeouts (`AbortSignal.timeout(ms)`) so hung upstream services do not stall server renders or client UIs indefinitely.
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

- **Strict Anti-Pattern:** **Never copy or synchronize server/API query results into Zustand stores.**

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

---

## 6. Performance Standards

1. **Server-First Zero-Bundle Default:** Keep data transformations, markdown/formatting libraries, and heavy validation schemas on the server whenever client interactivity does not need them.
2. **Image & Font Optimization:**
   - The base template uses the system font stack (no font downloads). When a custom typeface is adopted, load it via `next/font` (prefer `next/font/local` for reproducible offline builds) with `display: "swap"` and zero layout shift.
   - Render content images with `next/image`, explicit dimensions/aspect ratios, and `priority` (or `preload`) reserved strictly for above-the-fold LCP assets.
3. **Justified Lazy Loading:** Use `next/dynamic` for heavy below-the-fold or interaction-gated client chunks (rich text editors, complex charts, command palettes)—not indiscriminately on small components.
4. **Bundle Analysis & Budgets:**
   - Configure `@next/bundle-analyzer` script support so engineers can inspect server and client chunk graphs.
   - Establish baseline client JS budgets during P12 to catch accidental barrel-import bloat (e.g., importing entire icon packs or locale bundles).
5. **Core Web Vitals Targets:** Architect templates and layouts to meet healthy CWV thresholds out of the box: **LCP < 2.5s**, **INP < 200ms**, **CLS < 0.1**.
