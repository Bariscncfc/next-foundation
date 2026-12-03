# State Management Guide

How server state, client state, URL state, and local state are separated in a generated application, and the conventions for TanStack Query v5 and Zustand v5. The decisions behind it are in [ADR-0006](../adr/0006-server-and-client-state-separation.md) and [ADR-0017](../adr/0017-tanstack-query-and-zustand-state-architecture.md).

The code lives in `templates/base/src/lib/query/`, `lib/state/`, `providers/`, `hooks/`, and `utils/search-params.ts`. A complete, working example (the "people" feature) exists only in the playground: `playground-overlay/src/features/people/` and the `/showcase/state` page. Nothing from the example ships in generated applications.

---

## 1. Who owns which state

| State | Owner | Example |
| :--- | :--- | :--- |
| Data the server renders | React Server Components (`await` in the component) | A profile page, a dashboard summary |
| Server data the browser keeps, refetches, or mutates | TanStack Query | A list with filters, a detail that can be renamed |
| Shareable view state | The URL (`useSearchParams` and the History API) | Search text, page, sort, tab, selected row |
| Client state shared across components | Zustand (feature-scoped store) | Density preference, a bulk selection |
| State of one component | `useState` / `useReducer` | An open dialog, a draft input |
| Form state | React Hook Form + Zod (P9) | Not part of P7 |

Rules that follow from the table:

1. **Server data is never copied into a Zustand store.** A store holds ids and UI flags, and components read the records through a query. `eslint` rejects imports of `@tanstack/*`, `@/lib/query/*`, and `@/lib/api/*` from stores, and imports of Zustand from `src/lib/query/`.
2. **Shareable state lives in the URL, not in a store.** If a user would expect Back, a bookmark, or a shared link to restore it, it is URL state.
3. **Start at the top of the table.** Reach for the next row only when the previous one cannot do the job.
4. There is exactly one library per role. Redux, MobX, Jotai, SWR, and URL-state libraries are not part of the template (a test fails if they are installed).

---

## 2. QueryClient

`createQueryClient(config)` (`src/lib/query/query-client.ts`) is the only place query defaults are defined.

| Option | Default | Why |
| :--- | :--- | :--- |
| `staleTime` | 60 s | Data fetched on the server or recently is not refetched on every mount |
| `gcTime` | 5 min (`Infinity` on the server) | Inactive entries are collected; the server client lives for one request |
| `refetchOnWindowFocus` | `false` | Opt in per query where freshness matters |
| `refetchOnReconnect` | `true` | The network came back |
| `refetchOnMount` | `true` | Respects `staleTime`, so fresh data is not refetched |
| Query `retry` | one retry, transient failures only | See below |
| Mutation `retry` | `false` | A mutation is never repeated automatically |

Pass `{ defaultOptions, retry }` to override a section; every section merges with the defaults instead of replacing them.

### Retry policy

`shouldRetryQuery` (`src/lib/query/retry.ts`) retries only a P6 `ApiError` that is a network failure or an HTTP error with `retryable: true`. It never retries cancellation, timeout, validation, parse, invalid-request, `401`/`403`, or any other `4xx`. A `Retry-After` header longer than `maxDelayMs` disables the retry instead of being clipped. The default policy is one retry, a 1 s base delay, and a 5 s cap; `retry: { maxRetries, baseDelayMs, maxDelayMs }` changes it and invalid values throw a `RangeError`.

**Retries have exactly one owner.** The P6 HTTP clients (`clientApi`, `serverApi`) do not retry unless configured to, and the template does not configure them to. TanStack Query retries. If you enable `retry` on an HTTP client you get a retry inside a retry; a structure test asserts the entry points leave it off.

### Lifecycle

- **Server:** `getServerQueryClient()` (`src/lib/query/server.ts`, `import "server-only"`) is `cache(() => createQueryClient())`: one client per request, no module-level instance, no sharing between users. It has `retry: false` (a failed prefetch must not delay the response) and `gcTime: Infinity` (it is garbage with the request).
- **Browser:** `getQueryClient(partition)` returns one client per partition, created on first use. Creating it lazily (not in a `useState` initializer) keeps it stable if React suspends before the first commit. The root layout passes the locale (`<QueryProvider cachePartition={locale}>`): the client survives client-side navigation, so without a partition a language switch would show data cached for the previous locale. A new partition replaces the client (P12, [Performance & Caching Guide](./performance-caching.md)).
- `getQueryClient()` on the server returns a fresh client for every call, so it can never leak data even if it is called by mistake.

### Provider

`QueryProvider` (`src/providers/query-provider.tsx`) is a minimal Client Component that renders `QueryClientProvider` with the browser client. The root layout stays a Server Component and composes it next to `ThemeProvider` and `Toaster`. The Devtools are loaded with `lazy()` only when `NODE_ENV === "development"`; the production bundle contains none of it (`pnpm validate:standalone` scans the built chunks).

---

## 3. Query keys

Each feature owns a key factory in `features/<feature>/api/<feature>.keys.ts`. There is no global key file.

```ts
export const peopleKeys = {
  all: ["people"] as const,
  lists: () => [...peopleKeys.all, "list"] as const,
  pageLists: () => [...peopleKeys.lists(), "page"] as const,
  list: (filters: PeopleListFilters) => [...peopleKeys.pageLists(), filters] as const,
  infiniteLists: () => [...peopleKeys.lists(), "infinite"] as const,
  infinite: (filters: PeopleInfiniteFilters) => [...peopleKeys.infiniteLists(), filters] as const,
  details: () => [...peopleKeys.all, "detail"] as const,
  detail: (id: string) => [...peopleKeys.details(), id] as const,
};
```

- **General to specific**, so a prefix invalidates a whole family: `all`, `lists()`, `pageLists()`, `detail(id)`.
- **Every dependency of the data is in the key** (filters, page, id) as plain serializable values. Never put a token, a secret, or a function in a key. Object property order does not matter (Query hashes keys with sorted properties).
- **A page list and an infinite list never share an entry**: their data shapes differ, so they have different segments (`page` and `infinite`).

---

## 4. Query options

Define `queryOptions`/`infiniteQueryOptions` once, next to the feature, and reuse them for `useQuery`, server and browser prefetching, `getQueryData`, and `invalidateQueries`.

```ts
export function createPeopleQueries(api: PeopleApi) {
  return {
    list: (filters: PeopleListFilters) =>
      queryOptions({
        queryKey: peopleKeys.list(filters),
        queryFn: ({ signal }) => api.list(filters, { signal }),
      }),
    // ...
  };
}
```

- **Forward the `signal`** to the request. A superseded or unmounted query then cancels its HTTP call.
- **The definitions take an API object**, so the browser binds `clientApi` (`people.client.ts`) and the server binds `serverApi` (`people.server.ts`, server-only) while both share keys, schemas, and response types. The definitions import no server-only module and no component.
- **No assertions.** Response types come from the Zod schema passed to the HTTP client.

---

## 5. Server rendering, prefetching, or client-only?

| Situation | Use |
| :--- | :--- |
| The data is shown once and nothing on the page needs to refetch or mutate it | **Direct RSC fetching**: `await serverApi.get(...)` in the Server Component. No Query involved. |
| The first render needs the data, and the browser then filters, paginates, mutates, or refetches it | **Prefetch + hydration**: prefetch on the server, `HydrationBoundary`, `useQuery` in a Client Component. |
| The data is only meaningful after a user action, or depends on browser-only state | **Client-only query**: `useQuery` with `clientApi`, no server work. |

Prefetch and hydration:

```tsx
// Server Component
const queryClient = getServerQueryClient();
await prefetchPeopleList(queryClient, filters);   // serverApi, same key as the browser
return (
  <HydrationBoundary state={dehydrate(queryClient)}>
    <PeopleListPanel />
  </HydrationBoundary>
);
```

- The browser's `useQuery` uses the same key, so it finds the hydrated data and, because of `staleTime`, does not refetch on mount.
- **A failed prefetch does not throw and is not dehydrated** (only successful queries are). The browser fetches the data itself and shows its own loading and error states.
- **Only browser-intended data is dehydrated.** `dehydrate(queryClient)` ships everything prefetched in that request, so prefetch only what the client components below the boundary read. `meta: { dehydrate: false }` on a query opts it out.
- Wrap the async part in `<Suspense>` so the page shell streams while the prefetch runs.

---

## 6. Mutations

Mutation options live next to the feature (`createPeopleMutations`). Conventions:

- **No automatic retry.** A mutation may not be idempotent.
- **No notifications and no navigation inside the options.** The component that calls `mutate` decides what the user sees (`toast`, redirect, closing a dialog), so a mutation can be reused with different feedback. The query layer imports no UI.
- **Prevent duplicate submissions** with the mutation's `isPending` (disable the button, ignore a second submit).
- **Targeted invalidation.** Invalidate the smallest family that can be stale: `peopleKeys.pageLists()`, `peopleKeys.detail(id)`. Never `invalidateQueries()` without a key.
- **Return the `invalidateQueries` promise** from `onSuccess`/`onSettled` to keep `isPending` true until the visible data is fresh. Invalidating a view the user is not looking at (infinite lists refetch every loaded page one after another) is started without awaiting it, so it does not hold the mutation open.

### Invalidate or `setQueryData`?

| Use | When |
| :--- | :--- |
| `invalidateQueries` | The server decides the result: a created item's position in a sorted, filtered, paginated list; counts; anything derived |
| `setQueryData` | The response already is the new state of one entity (a rename returns the person); also to seed a detail cache after a create |

Often both: write the known entity with `setQueryData` and invalidate the lists that depend on it.

### Optimistic update (example: rename)

`createPeopleMutations(...).update(id)` is the reference implementation. The steps:

1. `onMutate`: `cancelQueries` for the affected keys (so an in-flight refetch cannot overwrite the optimistic value), record the previous value of the entity (from the detail and from each cached page list) with `getQueryData`/`getQueriesData`, apply the change with `setQueryData`/`setQueriesData`, return what was recorded.
2. `onError`: undo this change as an **inverse patch of this entity only**, and only where the cached value is still the optimistic one. Never restore a whole cached page or list from a snapshot: that would overwrite other entities' finished updates. Nothing cached means nothing to update and nothing to roll back; the code never invents cache entries.
3. `onSuccess`: write the server's response, which is the authority (it may normalize the value).
4. `onSettled`: invalidate. This only runs when the last overlapping update settles (`isMutating(...) <= 1`).

Concurrency: two renames of one person run one after the other (`scope: { id: "person:<id>" }`) so requests cannot arrive out of order. A rollback leaves a newer value of the same person and every other person untouched (both are covered by tests). When updates of one person overlap, the previous value a later mutation recorded can itself be optimistic, so the server stays the authority: each response overwrites the cache and the last settling mutation invalidates, which corrects any interim value. Updates of different people run in parallel.

**Do not use optimistic updates for sensitive or irreversible operations** (delete, payment, permission changes). The example's delete waits for the server, closes after success, and only then removes the selection.

---

## 7. Pagination

Reuse the P6 types (`PageResponse`, `CursorResponse` in `src/types/pagination.ts`).

- **Page-based:** the page and every filter are in the key. Use `placeholderData: keepPreviousData` so the previous page stays on screen (dimmed, `aria-busy`) while the next one loads. Prefetch the next page on hover or focus of the "Next" button. Disable "Next" when `page >= totalPages` or while showing placeholder data.
- **Cursor-based / infinite:** `infiniteQueryOptions` with `initialPageParam` and `getNextPageParam: (last) => last.nextCursor` (return `undefined` or `null` to end the list). The cursor is opaque. Filters are in the key; the position is not.
- **Guard "Load more"**: `fetchNextPage()` called while a page is loading cancels and restarts that request. The example only calls it when `hasNextPage && !isFetchingNextPage`.
- An empty first page is a normal empty state, not an error. `P9` owns the production data table.

---

## 8. Showing query state

Use the P5 feedback components; there is deliberately no universal "QueryBoundary" component, because the right empty and error UI differs per feature.

| Query state | UI |
| :--- | :--- |
| `isPending` (no data yet) | `LoadingState` |
| `isFetching` with data | Keep the content; show a quiet "Updating…" status. **Never a full-page skeleton on a background refetch** |
| `isPlaceholderData` | Previous content, dimmed, `aria-busy` |
| Error with no data | `ErrorState` with `describeQueryError(error)` and `onRetry={refetch}` |
| Error with data (a failed refetch) | Keep the data, show an inline message and a retry |
| Success, no items | `EmptyState` (with "Clear filters" when filters are active) |
| Mutation `isPending` | Disabled, `aria-busy` submit button with a pending label |

`describeQueryError(error)` (`src/lib/query/errors.ts`) returns `{ message, reference }`: the P6 `ApiError` message (already generic and safe) and its `requestId`. Anything that is not an `ApiError` becomes "Something went wrong. Please try again." Raw server messages, stacks, and response bodies never reach the UI.

---

## 9. Zustand

A store holds **client state that has no better owner**: a preference, a transient selection, a multi-step UI flow shared by distant components.

### Feature-scoped vanilla stores

```ts
// features/people/stores/selection.store.ts
export function createSelectionStore(initialState: Partial<SelectionState> = {}) {
  const initial = { selectedIds: initialState.selectedIds ?? [] };
  return createStore<SelectionStore>()((set) => ({
    ...initial,
    toggle: (id) => set((state) => ({ selectedIds: /* new array */ })),
    reset: () => set(initial),
  }));
}
```

- **Factories, not singletons.** `createStore` (vanilla) returns an independent instance. Updates are immutable. State is explicit and has a `reset`.
- **A store belongs to a feature** (`features/<feature>/stores/`) or, for an app-wide preference, to `src/stores/`. There is no giant global store.
- **React bindings** come from `createStoreContext(createStore)` (`src/lib/state/create-store-context.tsx`): a provider that creates one instance with `useState`, plus `useScopedStore(selector)` and `useStoreApi()`. Context exists only to scope an instance to a subtree (a list, a request, a test).

### SSR safety

| Store kind | Rule |
| :--- | :--- |
| **Request-scoped** (per provider instance) | Created inside the provider with `useState(() => createStore(initial))`. The server and the browser create their own instance from the same initial state, so the first render matches. Use for anything that is not browser-only. |
| **Browser-only global** (a persisted preference) | Created lazily by a getter. On the server the getter returns a throwaway store with the default state, so no mutable store exists at module level and nothing leaks between requests. |

A structure test fails if a store or a `QueryClient` is created at module level.

### Persisted preference (example: density)

`src/stores/density.store.ts` (playground) is the reference.

- `persist` with a `name`, `version`, `partialize` (only `density`, never actions), `skipHydration: true`, a `merge` that validates with Zod, and a `migrate` that discards unknown versions.
- **No hydration mismatch.** `skipHydration` keeps the first browser render equal to the server HTML. `useDensityRehydration()` reads `localStorage` in an effect, so the preference applies right after hydration without blocking rendering.
- **Safe storage.** `createSafeJsonStorage()` (`src/lib/state/safe-storage.ts`) turns a missing, blocked, full, or corrupt `localStorage` into "nothing stored"; `set()` never throws.
- **Migration.** When the persisted shape changes, increase `version` and convert the old versions in `migrate`. The current code has only version 1, so it discards anything else (and `merge` falls back to the default for data that fails validation).
- **Never persist** server data, a query cache, tokens, or personal data. Theme is `next-themes`' job; do not duplicate it in a store. Zustand stores also never import `@/lib/auth/*` (ESLint-enforced); user/tenant TanStack Query cache scoping and logout purging live in `src/lib/auth/client/query-isolation.ts` ([Authentication & Authorization Guide](./authentication.md#9-tanstack-query--client-state-isolation)).

### Selectors and performance

- Select **one field or one action** per call: `useStore(store, (s) => s.density)`. Never subscribe to the whole store.
- When one component needs several fields, select an object with `useShallow`; the output is then stable while the fields are.
- Compute derived values in the selector or while rendering. Do not add `useMemo` without a measured reason.
- Selector subscriptions rerender a component only when its selected value changes. This guide makes no claim about speed-ups beyond that.

---

## 10. URL state

The URL owns view state that should survive a reload or be shared. The helpers are in `src/utils/search-params.ts` and `src/hooks/use-search-param-updates.ts`.

- **Read:** a Server Component parses `searchParams` with a Zod schema; a Client Component uses `useSearchParams()` and parses the same way. Search parameters are untrusted: every field uses `.catch(default)`, so a hand-edited or stale link renders the default view instead of throwing (`parsePeopleSearchParams`).
- **Write:** `applySearchParamUpdates(current, updates)` changes only the named parameters (`null`, an empty string, or an empty array removes one) and preserves all others, so unrelated state such as `?person=` survives a filter change.
- **push vs replace:** `updateSearchParams(updates, { history: "push" | "replace" })`. Use `push` for discrete navigation (page change, role filter, sort toggle, row selection) so Back works; use `replace` for refinements that should not litter history (each committed search text).
- **Reset the page** when a filter changes (`page: null`).
- **No duplicate navigation:** the hook returns early when the URL would not change.
- **Debounce free text** before writing it to the URL (the example uses 300 ms).

The hook writes with `window.history.pushState`/`replaceState`. Next.js integrates these with `useSearchParams`, so client components update without a server round trip. A view whose data comes from a Server Component must instead navigate with `router.push`/`replace` (a Server Component re-renders on every URL change, which costs a request); the example prefetches on the server only for the first render and then queries from the browser, so it can avoid that cost. Data tables (`P9`) build on these helpers: URL builders for page, sort, and filters, allowlisted backend sort fields, and selection scoped to the visible rows are described in the [Forms & Data Management Guide](./forms-data-management.md#22-url-state).

---

## 11. Errors and notifications

- The `QueryClient` knows nothing about the UI: it imports no Sonner, no router, no component.
- Errors reach components as normalized P6 `ApiError`s. A `401`/`403` is shown as an error; **nothing redirects automatically** (authentication belongs to `P8`).
- **One notification per failure.** Decide at the call site: either an inline message (field errors from `error.fieldErrors`) or a toast, not both. The create form shows a field error inline and toasts only when there is none.
- There is no global `onError` that toasts every failure; that produces duplicates and hides which feature failed. Add a feature-level notification in the component that calls `mutate`.

---

## 12. Verification

| Command | Covers |
| :--- | :--- |
| `pnpm test:state` | Retry classification, defaults, lifecycle, hydration without refetch, dehydration rules; keys, queries, mutations, optimistic updates, rollback; stores, persistence, URL parsing and helpers; structure boundaries |
| `pnpm check:architecture` | The above plus the ESLint fixtures for store and query isolation |
| `pnpm validate:standalone` | The same tests against a standalone copy; no Devtools in the production bundles; no example routes in the template |

Components (`.tsx`) are covered by the type-check, lint fixtures, structure tests, the production build, and recorded browser checks of `/showcase/state`. Behavioral component tests arrive with `P13`.
