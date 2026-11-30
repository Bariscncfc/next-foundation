# ADR-0019: Forms and Data Table Architecture

## Status

Accepted (Verified in P9)

## Context

P9 adds form and data table infrastructure to `templates/base` on top of the design system (P4), layouts (P5), the HTTP client (P6), TanStack Query and URL state (P7), and authorization (P8). Findings while implementing it:

1. **HTML inputs cannot hold the values applications submit.** A number field holds text (`""`, `"0"`, `"12."`); coercing it with `Number()` turns `""` into `0` and invalid text into `NaN`. A date field holds a calendar day, and `new Date("2026-03-14")` is UTC midnight, which is March 13 west of UTC.
2. **Backend field names are untrusted input.** Applying them with `setError(name)` lets a response address any path, including `__proto__` and `constructor.prototype`. Backends also disagree on spelling: ASP.NET Core sends `Milestones[0].Title`, JSON:API sends `/data/attributes/title`, others send `items.0.title`.
3. **Validation failures and other failures need different UI.** A `400`/`422` with field errors belongs on the fields; a `500`, timeout, or `403` is one message with a support reference. P6's `ApiError` already separates them (`fieldErrors`, `requestId`, `retryable`) and reads RFC 9457 `errors` records; it deliberately never copies `title`/`detail`, and it reads the request id from `requestId`/`request_id` or the `x-request-id` header, not from .NET's `traceId`.
4. **Zod 4 rejects a missing object key for a plain `z.unknown().transform()`**, even when the transform accepts `undefined`. The URL-state builders initially used that form, so a URL without `?priority=` threw. The behavioral tests caught it; the builders start from `z.unknown().optional()`.
5. **TanStack Table v8 returns a mutable, internally memoized instance.** `eslint-plugin-react-hooks` 7 flags `useReactTable` with `react-hooks/incompatible-library`, because React Compiler memoization would freeze it. The template does not enable React Compiler, and the directive `"use no memo"` alone does not silence the rule.
6. **App Router has no navigation-blocking API.** There is no supported way to intercept `<Link>` navigation or Back/Forward; patching `history.pushState` or router internals breaks across Next.js releases.
7. **The approved libraries are compatible** with Next.js 16.4.6, React 19.3.1, TypeScript 6.0.3, and Zod 4.6.7: `react-hook-form` 7.92.0, `@hookform/resolvers` 7.0.9, `@tanstack/react-table` 8.21.3, `react-day-picker` 10.0.2, and `date-fns` 4.4.0 (verified by install, type-check, lint, Node-runner tests, and the production build). TanStack Table v9 exists; v8 is the requested and stable line.
8. **The P8 query cache guard broke private queries in development.** `AuthProvider` created its `createAuthCacheGuard` subscription inside `useMemo`. Browser validation of `/showcase/data-management` showed the effect: project lists refetched about every 430 ms, the cursor table never left its skeleton, and row selection was lost on every refetch. P9 was the first feature to render user-scoped queries under `AuthProvider`, which exposed it.
   - **Why render-time subscriptions are unsafe:** React may call a component, and the functions passed to `useMemo` or `useState`, without committing the result. Strict Mode does it on purpose in development (it calls them twice and keeps one); concurrent rendering does it in production when a render is interrupted or suspends. Nothing ever cleans up a side effect started in a discarded render. Here the discarded guard stayed subscribed to the `QueryCache` with no identity, and a guard with no identity evicts every private write, so each fetched result was removed and refetched.
   - **A second fault in the same code:** Strict Mode also runs effect cleanup once after mounting, which disposed the guard that was kept, so after the simulated remount no guard protected the cache at all.

## Decision

1. **Dependencies.**
   - `react-hook-form`, `@hookform/resolvers`, and `@tanstack/react-table` (pinned to the `^8` range) in `templates/base`.
   - `react-day-picker` because the shadcn `radix-vega` Calendar is built on it.
   - `date-fns`, which `react-day-picker` already depends on. It is declared directly because the pickers format display text with it (pnpm does not expose transitive packages).
   - No `cmdk`: the combobox is a Popover plus a listbox, so one fewer dependency.
   - No Formik, Yup, AG Grid, Syncfusion, DevExtreme, or another form or table framework. A structure test enforces it.
2. **Native React Hook Form.**
   - Features call `useForm<z.input<S>, unknown, z.output<S>>({ resolver: zodResolver(S), defaultValues })` themselves. There is no custom `useForm`.
   - Each field component uses `useController` for its own field, so typing re-renders only that field.
   - Defaults are explicit, and `reset` follows RHF semantics.
3. **Zod value builders in `src/lib/forms/validation.ts`.**
   - Numbers: `numberInput` and `optionalNumberInput` parse plain decimal text. `""` becomes a required-error or `null`, never `0`. Exponent, hex, and separators are invalid.
   - Dates: `dateOnlyInput`, `optionalDateOnlyInput`, `dateRangeInput`, and `requiredDateRangeInput` work on `YYYY-MM-DD` strings.
   - Files: `fileListInput` validates with the same rules as the file input.
4. **Three date kinds, kept apart** (`src/utils/dates.ts`):
   - Date-only values travel as `YYYY-MM-DD` strings and become `Date` objects only at local midnight for the picker.
   - Local date-time values (`datetime-local`) convert to UTC instants through the runtime zone.
   - UTC timestamps are the only instants that are sent.
5. **Accessible field components** in `src/components/shared/forms/`:
   - Text-style fields: `FormField` (a render prop for custom controls), `FormInput`, `FormTextarea`, and `FormNumberInput`.
   - Choice fields: `FormSelect`, `FormMultiSelect`, `FormCombobox`, `FormCheckbox`, `FormRadioGroup`, and `FormSwitch`.
   - Date and file fields: `FormDatePicker`, `FormDateRangePicker`, and `FormFileUpload`.
   - Form-level components: `FormErrorSummary` and `FormActions`.
   - Each field wires `aria-invalid`, `aria-describedby` (description and error), `aria-required`, and labels.
   - Options are typed, and select-style fields support empty, disabled, loading, and empty-result states. Async options are supplied by the caller; the combobox only reports a debounced search string.
   - Built on the shadcn `field`, `calendar`, and `table` primitives (32 primitives in total).
6. **Files.**
   - Single or multiple selection, drag and drop, `accept`, maximum size and count, and removal.
   - Previews use object URLs that are revoked in a React 19 ref-callback cleanup.
   - `File` objects live only in form state, never in a store or the query cache.
   - Uploads send `FormData` through the P6 client without a manual `Content-Type`, are cancellable through `AbortSignal`, are never retried (POST), and show an indeterminate busy state instead of simulated progress.
   - Client checks are documented as a convenience, not a security boundary.
7. **Backend field-error mapping** (`src/lib/forms/field-errors.ts`):
   - `parseFieldPath` accepts dotted, bracket (ASP.NET Core), JSON Pointer, and `$.` paths. It rejects `__proto__`, `prototype`, `constructor`, malformed segments, and excessive depth or length.
   - `mapFieldErrors` camel-cases segments and applies a name only when it matches the feature's `fields` allowlist, an `aliases` entry (own keys only), or a `resolve` function for array items.
   - Unknown fields become form-level messages, and the raw names are kept for diagnostics, never rendered.
   - `handleSubmitError` writes validation failures (`400`, `409`, and `422` with field errors) into the form and returns every other failure as `{ message, reference, status, retryable }`. Raw bodies never reach the form.
   - A .NET `traceId` is not a request id. Backends send `x-request-id`, or the application maps `traceId` with a P6 `ErrorAdapter`.
8. **Submission.**
   - Submits go through TanStack mutations with P7 conventions: no automatic retry, targeted invalidation, and toasts decided by the component.
   - RHF's `isSubmitting` disables the submit button while the promise is pending.
   - `singleFlight` is available for handlers that can fire twice before a re-render.
   - Edit forms pass server data through RHF `values` with `resetOptions: { keepDirtyValues: true }`, so a refetch never overwrites what the user changed, and mount with `key={entity.id}`, so a different record is a new form.
9. **Unsaved changes.**
   - `useUnsavedChanges` registers a `beforeunload` listener only while the form is dirty (a permanent listener disables the back-forward cache).
   - Its `confirmNavigation(proceed)` runs a `ConfirmDialog` for navigation the feature controls (closing a sheet, Cancel).
   - `<Link>` and Back/Forward are not intercepted, and this is documented. Nothing patches the router or the History API (structure test).
10. **Headless data table** in `src/components/shared/data-table/` and `src/lib/data-table/`:
    - `useDataTable` is the single `useReactTable` call. It applies the mode options in one place:
      - `client`: client row models for filtering, sorting, pagination, and facets.
      - `server`: manual pagination, sorting, and filtering, with no client row models, so a backend page is never re-sorted or re-sliced.
    - It requires a stable `getRowId`.
    - Server pagination is either a known total or an unknown total with `hasNextPage`. "of N" and First/Last appear only for a known total.
    - Table pages are zero-based; backend and URL pages are one-based, converted only at those edges.
    - `clampPageIndex` handles a delete that empties the last page.
11. **URL state.**
    - Builders (`pageParam`, `pageSizeParam`, `sortParam`, `searchTextParam`, `enumParam`, `multiEnumParam`, `booleanParam`, `dateOnlyParam`) parse untrusted parameters with fallbacks.
    - `toTableSearchParamUpdates` omits defaults.
    - Writes go through P7's `useSearchParamUpdates`, which preserves unrelated parameters, pushes entries for page, sort, and filter changes, and replaces them for typing and page corrections.
    - Sort columns reach the backend only through a feature-owned allowlist (`toBackendSort`), and filter values only through enum allowlists. The URL is the single owner of list state; nothing is copied into Zustand.
12. **Selection and visibility.**
    - Selection is keyed by row id, scoped to the current query, and filtered to the visible rows (`retainVisibleSelection`), so bulk actions never act on rows the user cannot see.
    - Column visibility and sizing stay in table state and are not persisted. `sanitizeColumnVisibility` validates any restored map.
13. **Permissions stay at the feature level.**
    - The table and form layers import no auth, query, API client, or store module (ESLint, with fixtures in both directions).
    - Features decide actions from `usePermission` and server-provided per-row capabilities, and the server re-authorizes every request.
    - There is no new permission system and no generic CRUD engine.
14. **`forms` and `data-table` are independent.** Neither may import the other (ESLint fixtures), which prepares their extraction as P16 modules.
15. **React Compiler compatibility.**
    - `use-data-table.ts` and the components that receive the table instance declare `"use no memo"`.
    - The single `useReactTable` call carries `// eslint-disable-next-line react-hooks/incompatible-library -- acknowledged: TanStack Table opts out of React Compiler memoization`.
    - A structure test asserts that this is the only such exception in the template and playground.
16. **The example feature is playground-only.** `playground-overlay/` holds `features/projects`, `/showcase/data-management`, and the `/api/playground/projects` fixture backend:
    - Deterministic, tenant-scoped data.
    - Every handler authorized through P8 with server-side allowlisting.
    - .NET-style `ValidationProblemDetails`.
    - Multipart uploads with server re-validation.
    - A cursor endpoint without totals.
    - `pnpm validate:standalone` asserts that none of it is served by the template.
17. **`AuthProvider` owns the query cache guard in one effect (P8 correction).**
    - The effect creates the guard with the current session as its identity, stores it in a ref, and disposes it in its own cleanup. A Strict Mode setup, cleanup, setup sequence therefore ends with exactly one subscriber, and an abandoned render creates nothing.
    - A separate effect calls `transitionIdentity` when the session changes. Login and logout reach the guard through the ref; logout also clears the private cache directly.
    - **Isolation on attach:** a new guard removes every private entry that is not tagged with the active identity by `scopedQueryKey`: other users, other tenants, and untagged private entries whose owner it cannot know. Public entries (`meta: { authScope: "public" }`) and the active identity's tagged entries stay, so queries that children started in the same commit keep running.
    - **Unchanged invariants:** identity transitions still advance the epoch, cancel and remove private queries, reset registered stores, and evict late responses started under a previous identity.

## Alternatives Considered

1. **A custom `useForm` wrapper or schema-driven form generator:** less boilerplate per form, but it hides RHF's API, typing, and performance model, and every RHF feature must be re-exposed.
2. **`type="number"` inputs with `valueAsNumber`:** native spinners, but `""` becomes `NaN`, browsers accept `1e3`, and the field cannot hold intermediate text.
3. **Passing backend field names straight to `setError`:** simplest, but it lets the backend address arbitrary paths, including prototype keys.
4. **`cmdk` for the combobox:** a richer command menu, but an extra dependency for a single field type.
5. **TanStack Table v9:** newer API, but not the requested line, and its ecosystem (shadcn examples) still targets v8.
6. **Enabling React Compiler and memoizing around the table instance:** blocked by TanStack Table's mutable instance; the lint exception documents the boundary instead.
7. **Blocking navigation by patching `history.pushState` or the router:** catches more cases, but relies on internals that change between Next.js releases.
8. **Persisting table preferences (visibility, sizing):** convenient, but it adds a storage contract and versioning that no P9 requirement asks for. The sanitizer exists for features that opt in.

## Consequences

- Generated applications get typed, accessible form fields and a headless table with no runtime dependency on Next Foundation packages.
- Forms read backend validation from P6 `ApiError` without trusting raw names or bodies. Backends that use `traceId` need an `ErrorAdapter` to expose a reference.
- The base template carries `react-hook-form`, `@hookform/resolvers`, `@tanstack/react-table`, `react-day-picker`, and `date-fns` until P16 extracts the `forms` and `data-table` modules.
- Executable behavior is covered by 63 Node-runner tests:
  - `pnpm test:forms`: `forms-behavior` and `forms-data-boundaries`.
  - `pnpm test:data-table`: `data-table-behavior`, including real `createTable` instances.
  - They also run in `pnpm check:architecture`, CI, and `pnpm validate:standalone`.
- Component interaction tests (keyboard, focus, screen-reader output) remain deferred to P13 (RTL, Playwright).
- The guard correction is covered by three tests in `pnpm test:auth`:
  - Attach isolation: other users, other tenants, and untagged private entries are removed; the active identity's and public entries stay; a disposed guard stops evicting.
  - The provider's effect sequence (setup, cleanup, setup) leaves exactly one `QueryCache` subscriber, and an undisposed guard reproduces the eviction that caused the refetch loop.
  - A source check that `AuthProvider` creates and disposes the guard inside one `useEffect` and never in `useMemo` or `useState`.
- These tests exercise the guard and replay the provider's lifecycle calls; they do not render `AuthProvider` under React Strict Mode. The real React lifecycle was verified in the browser, in development (Strict Mode on) and in production: requests settle, selection survives refetches, and logout and identity switches purge the previous user's and tenant's data.

## Trade-offs

- The combobox implements keyboard handling itself instead of delegating to `cmdk`; it covers arrow, Home, End, Enter, and Escape, but not type-ahead outside the search box.
- `beforeunload` plus explicit `confirmNavigation` cannot protect `<Link>` clicks or Back/Forward. Features with critical drafts should keep the editor in a dialog or sheet, or autosave.
- The lint exception for `useReactTable` must be revisited when React Compiler is enabled or TanStack Table ships a compiler-compatible API.
- Sort removal is disabled in URL-driven tables because the URL cannot distinguish "unsorted" from "default sort".
- Cache isolation limits:
  - The attach sweep runs in an effect, after the first commit. Private data is guaranteed not to render for another identity only when its key comes from `scopedQueryKey`, because the key itself then selects the current user's entry. An untagged private entry left in the cache from outside any `AuthProvider` lifecycle could render for one commit before the sweep removes it. Logout and identity switches purge eagerly, so this needs a cache populated elsewhere, for example by a page without `AuthProvider`.
  - An untagged private query that a child starts in the same commit is removed by the sweep and fetched again.
  - A React-rendered Strict Mode regression test arrives with the component test infrastructure in P13.
