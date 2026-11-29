# ADR-0017: TanStack Query and Zustand State Architecture

## Status

Accepted (Verified in P7)

## Context

P7 turns the separation of [ADR-0006](./0006-server-and-client-state-separation.md) into code in `templates/base`. Findings while implementing it:

1. **A `QueryClient` shared on the server leaks data between users.** In the App Router the module scope outlives requests, so a module-level client (or store) is a cross-request cache. Dehydrating a shared server client would also ship every prefetched entry to every browser.
2. **Two retry layers multiply.** P6's HTTP client can retry; TanStack Query retries by default. Both enabled means up to `(1 + a) × (1 + b)` requests per failure, each possibly honoring `Retry-After`.
3. **`localStorage` is unavailable on the server and fragile in the browser** (blocked, full, corrupt, written by another version). A persisted Zustand store that reads it during the first render also produces a hydration mismatch.
4. **Server prefetching and browser fetching must not share a client.** The server uses `serverApi` (private base URL, `server-only`), the browser uses `clientApi`. Query definitions that import either one directly cannot be reused in the other environment.
5. **Navigation APIs have a cost model.** `router.push` re-renders Server Components (a request); the History API integrated with `useSearchParams` updates client components without one.
6. **TanStack Query 5.108 and Zustand 5.1 are compatible with Next.js 16.4.6, React 19.3.1, and TypeScript 6.0.3** with no peer-dependency conflict (verified by install, type-check, tests, and the production build).

## Decision

1. **Dependencies.** `@tanstack/react-query` and `@tanstack/react-query-devtools` (v5) and `zustand` (v5) in `templates/base`. No other state library.
2. **One configurable `QueryClient` factory** (`createQueryClient`) with the documented defaults, per-section overrides, and a `retry` policy. It imports P6's `ApiError` and no UI.
3. **Query owns retries.** The query retry function retries only network errors and `retryable` HTTP errors, at most once, never `401`/`403`, cancellation, validation, parse, or invalid-request failures, and gives up when `Retry-After` exceeds a bound. The HTTP clients are left with retries off; a structure test enforces it. Server clients never retry.
4. **Lifecycle.** The server client is `cache(() => createQueryClient())` in a `server-only` module (one per request, `gcTime: Infinity`). The browser client is a lazily created singleton, selected by `environmentManager.isServer()`. No module-level client exists.
5. **Provider.** A minimal Client Component `QueryProvider` in the root layout, which stays a Server Component. The Devtools are `lazy()`-loaded behind `NODE_ENV === "development"`, so production bundles do not contain them.
6. **Feature-scoped keys and options.** Key factories and `queryOptions`/`infiniteQueryOptions` live in the feature, take an API object (`createXQueries(api)`), and are bound to `clientApi` in the browser and to `serverApi` in a `server-only` module. Page and infinite lists use distinct key segments. The `AbortSignal` is forwarded.
7. **Hydration.** Server Components prefetch into the request-scoped client and render `HydrationBoundary`. Only successful queries are dehydrated, a query can opt out with `meta.dehydrate === false`, and a failed prefetch is not an error. `staleTime` prevents a refetch right after hydration.
8. **Mutations.** No retry, no notifications or navigation in the options, targeted invalidation, `setQueryData` only when the response is the new entity. Mutation `scope` serializes updates of the same entity. The reference optimistic update touches the detail and the page lists, rolls back as an inverse patch of the one entity (only while the cached value is still the optimistic one, so it cannot overwrite other entities' finished updates or a newer value), reconciles with the response, and invalidates when the last overlapping mutation settles.
9. **Zustand.** Vanilla `createStore` factories per feature, React bindings through a generic `createStoreContext` for scoped instances, selectors for single fields, `useShallow` for multiple fields. Two SSR classes: request-scoped (instance per provider) and browser-only global (lazy getter, throwaway store on the server).
10. **Persistence.** `persist` with `partialize`, `version`, a Zod-validating `merge`, a `migrate` that discards unknown versions, `skipHydration` plus an effect-driven rehydrate (no hydration mismatch, non-blocking), and a `createSafeJsonStorage` that never throws. Caches, tokens, personal data, and the theme are never persisted.
11. **URL state.** Pure helpers (`applySearchParamUpdates`, `toSearchParamsRecord`, `buildHref`) and a hook that writes through the History API, with Zod schemas using `.catch(default)` for untrusted input. No third-party URL-state library.
12. **Isolation enforced by tooling.** ESLint rejects `@tanstack/*`, `@/lib/query/*`, and `@/lib/api/*` imports from stores and `zustand` imports from `src/lib/query/` (fixtures in both directions). Structure tests reject module-level clients and stores.
13. **Error and notification boundary.** `describeQueryError` produces safe text from `ApiError`; the `QueryClient` knows no UI; there is no automatic redirect on `401`/`403` and no global toast; call sites decide between inline errors and Sonner.
14. **The example feature is playground-only** (`playground-overlay/`): `/showcase/state`, `/api/playground/people`, `features/people`, and the density store never ship in generated applications, and `pnpm validate:standalone` asserts it.

## Alternatives Considered

1. **A shared server `QueryClient` per process:** fastest to write, leaks data across users and retains memory.
2. **Creating the browser client in `useState` inside the provider:** idiomatic, but a suspended first render can discard it and create a second one; the lazy singleton is stable.
3. **Retry in both the HTTP client and Query:** hides transient failures but multiplies requests and delays.
4. **Zustand's default `persist` storage and automatic hydration:** less code, but reads `localStorage` during the first client render (mismatch) and throws when storage is blocked.
5. **A module-level Zustand store with `create()`:** the common tutorial pattern, a cross-request singleton on the server.
6. **Router-based URL updates for every control:** triggers a Server Component render per keystroke or toggle; reserved for views whose data comes from the server.
7. **`nuqs` or another URL-state library:** convenient, but a new dependency for what a small tested helper does; advanced filtering belongs to `P9`.
8. **A single global key file or global store:** simple discovery, but couples features and defeats targeted invalidation.
9. **A universal query-rendering component:** hides the per-feature empty and error design.

## Consequences

- Every generated application from `templates/base` now includes `@tanstack/react-query`, its Devtools (development only), and `zustand`, plus a root `QueryProvider`. [ADR-0006](./0006-server-and-client-state-separation.md) states that `minimal` and `public-web` ship no state library; that becomes true when `P16` extracts these into the opt-in `query` and `zustand` modules. Until then the base template carries the dependencies and an unused provider.
- Feature authors follow one pattern: keys, options factory, browser and server bindings, a hook-free mutation factory.
- The state layer adds 111 Node-runner tests (`pnpm test:state`), 7 ESLint fixtures, and a named CI step.

## Trade-offs

- The root provider adds a small client boundary to every page and about one client-side library to every generated app until `P16`.
- The factory-with-API-object pattern is a little more indirection than importing `clientApi` inside a query function; it is what makes server prefetch and browser queries share keys.
- A persisted preference applies one effect after hydration, so a returning user can see the default for a frame. The alternative (reading storage during render) breaks hydration.
- Writing the History API directly avoids Server Component renders but bypasses `router` features such as `scroll` options and transitions. Server-driven views should use the router instead.
- Optimistic updates trade a correct-by-construction UI for responsiveness. When updates of one entity overlap, an interim value can be wrong until the last mutation invalidates; they are for reversible, non-sensitive changes only.
- Component behavior is verified by the type-check, lint fixtures, structure tests, and recorded browser checks; behavioral component tests wait for `P13`.
