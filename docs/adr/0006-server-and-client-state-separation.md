# ADR-0006: Server State and Client State Separation

## Status

Accepted

## Context

A recurring architectural failure in React applications is treating remote asynchronous server data (users, orders, permissions, dashboards) identically to local synchronous UI state (sidebar collapsed, active modal, command palette query) inside a single monolithic global store. This results in hand-written loading/error booleans, stale cache bugs, race conditions, and bloated boilerplate.

In a server-first Next.js App Router architecture, many views require **neither** a client query cache nor a global UI store because Server Components + URL search parameters handle data rendering and shareable filter state natively.

## Decision

Enforce strict separation across five state domains, installing external state libraries **only** as opt-in modules:

1. **Server Render Data:** React Server Components (default in `base`).
2. **Shareable Navigation & Filter State:** URL Search Parameters (`useSearchParams` / Next.js router).
3. **Local Interactive UI State:** React `useState` / `useReducer`.
4. **Form State:** `React Hook Form` + `Zod` (`modules/forms`).
5. **Client-Side Server State:** `TanStack Query` (`modules/query`) when client polling, optimistic updates, infinite scrolling, or interactive client cache invalidation is required.
6. **Shared Client UI State:** `Zustand` (`modules/zustand` — opt-in across all profiles) strictly for cross-tree synchronous client UI state that cannot live in URL params or local component state.

**Hard Rule:** Server state fetched from APIs must **never** be copied into Zustand stores.

## Alternatives Considered

1. **Redux Toolkit for Everything (RTK + RTK Query):** Powerful, but heavier ceremony and bundle footprint when teams only need lightweight UI stores or already leverage Server Components for most reads.
2. **SWR Instead of TanStack Query:** Lighter API, but TanStack Query v5 provides richer mutation lifecycles, optimistic update rollback primitives, infinite query controls, SSR `HydrationBoundary` ergonomics, and structural sharing needed in `enterprise` and `saas` profiles.
3. **React Context for High-Frequency Global Client State:** Causes broad subtree re-renders unless split manually into many micro-contexts; Zustand provides fine-grained selector subscriptions with minimal code when global client state is genuinely justified.

## Consequences

- `minimal` and `public-web` applications ship zero state-management libraries by default.
- `enterprise` and `saas` applications gain predictable cache invalidation via TanStack Query without global UI store pollution.
- When `zustand` is installed in an SSR/RSC app, stores follow Next.js SSR-safe store-factory patterns (preventing cross-request singleton leakage on the server).

## Trade-offs

- Engineers unfamiliar with strict server/client state separation must learn which category owns a given piece of state rather than reaching for one universal store.
