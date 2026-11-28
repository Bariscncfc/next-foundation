# ADR-0015: Layout Shells, Navigation Contract, and Shared Components

## Status

Accepted (Verified in P5)

## Context

P5 adds reusable application shells (dashboard, public, auth) and domain-agnostic shared compositions to `templates/base`. They must keep route content server-rendered, work without the `theme` module, stay free of authentication and global state until P8, and form a clean `layouts` module candidate for P16. Empirical findings with `shadcn@4.23.1`, Next.js `16.4.6`, React `19.3.1`, and `radix-ui`:

1. **The shadcn `sidebar` registry item imports `@/hooks/use-mobile`**, which violates the `ui` boundary (primitives import only `utils` and `types`), and its `useIsMobile` uses `useEffect` + `useState`, so the first client render differs from the server.
2. **Re-running `shadcn add` for the new primitives would overwrite six existing P4 primitives** whose only differences are the `cn` import and formatting.
3. **Radix dialogs restore focus only to their own `Trigger`.** `SidebarTrigger` is a plain button and `ConfirmDialog` is controlled without a trigger, so closing the mobile drawer or the dialog dropped focus to `<body>` (found in browser validation).
4. **`asChild` merging overrides handlers spread after a component's own props.** The sidebar's tooltip trigger passed its own `onClick` through `SidebarMenuButton`, which replaced the link's close-the-drawer handler (found in browser validation).
5. **A catch-all parallel-route breadcrumb slot went stale** after client navigations that started on a dynamic `settings/[section]` route: the router sent an outdated slot path without a refetch marker and the server returned no slot data. Other dynamic routes updated correctly.
6. **`PageProps`/`LayoutProps` route-type globals exist only after `next typegen`**, but CI lints before type-checking, so using them produced `no-unsafe-*` lint errors on a fresh checkout.

## Decision

- **Layouts are a separate boundaries element** (`src/components/layouts`). Only `src/app` may import it; layouts may import `ui`, `shared`, `hooks`, `i18n`, `lib`, `config`, `types`, `utils`. Features and shared components may not import layouts. Lint fixtures cover allowed and rejected imports.
- **Layouts are theme-agnostic:** a `no-restricted-imports` rule rejects `next-themes` and the theme switcher in `src/components/layouts`; the switcher is passed through a slot.
- **Slot-based Server Component layouts** (`AppShell`, `AppHeader`, `DashboardLayout`, `PublicLayout`, `AuthLayout`). Client code is limited to leaves: `SidebarNav`, `PublicNav`/`PublicMobileNav`, `UserMenu`, `ConfirmDialog`, and the shadcn sidebar primitives. Icons are passed as elements so navigation data can cross the server/client boundary.
- **Typed navigation contract and pure matcher** (`src/types/navigation.ts`, `src/utils/navigation.ts`): groups, one level of nesting, badges, disabled and external links, `exact`/`segment` matching where segment boundaries are respected (`/users` never matches `/users-old`) and the most specific match wins. `filterNavGroups` supports permission or feature-flag filtering and is documented as presentation only, not authorization. Tested by `quality-fixtures/navigation.test.mjs`.
- **shadcn `sidebar`, `collapsible`, and `breadcrumb` primitives**, extracted with `shadcn view` and adapted by hand instead of `shadcn add`. Local changes to `sidebar.tsx` are listed in its header: inlined `useSyncExternalStore` media query (desktop server snapshot), `SameSite=Lax` on the preference cookie, `aria-expanded` on the trigger, a visible drawer close button, a deterministic skeleton width, and focus restoration to the drawer's opener. Sidebar tokens were added to `globals.css` and to the contrast test.
- **Sidebar preference via cookie, read by the route layout**, not by the template: `DashboardLayout` takes `defaultSidebarOpen`, so static segments stay static unless the app opts into persistence.
- **Shared components** (`PageContainer`, `PageHeader`, `SectionHeader`, `ContentCard`, `EmptyState`, `ErrorState`, `ForbiddenState`, `LoadingState`, `PageSkeleton`, `Breadcrumbs`, `SkipToContent`, `UserMenu`, `ConfirmDialog`). `ResponsiveContainer` was not added: `PageContainer` already covers width and gutters. The P2 `error.tsx`, `global-error.tsx`, and `loading.tsx` boundaries reuse `ErrorState` and `LoadingState`.
- **`ConfirmDialog` is controlled**, ignores duplicate confirmations while pending (ref plus state), blocks dismissal while pending by default, forwards rejections to `onError` or re-throws them, and restores focus to its opener. There is no global imperative confirm service.
- **Handler composition:** components that receive props through `asChild` compose `onClick` instead of letting spread props override it.
- **Explicit route prop types** in route files instead of the generated `PageProps`/`LayoutProps` globals, so lint passes before `next typegen`.
- **Showcase routes in `playground-overlay/src/app/showcase/`**; header breadcrumbs in the dashboard demo are derived on the client from `usePathname()` with application-owned labels, not a parallel route.
- **No new dependencies.**

## Alternatives Considered

1. **Layouts inside `components/shared`.** Rejected: features could then import application shells, inverting the composition direction, and the `layouts` module boundary would not be enforceable.
2. **Run `shadcn add sidebar breadcrumb collapsible`.** Rejected: it overwrites existing primitives and re-adds the `cn` package; `shadcn view` gives the same source without side effects.
3. **Keep `@/hooks/use-mobile` from the registry.** Rejected: breaks the `ui` boundary and causes a first-render mismatch.
4. **Read the sidebar cookie inside `DashboardLayout`.** Rejected: it would force every dashboard segment to be dynamic.
5. **Template-level `src/config/navigation.ts` with sample routes.** Rejected: the template has no such routes; demo data lives in the overlay.
6. **Parallel-route header breadcrumbs (`@breadcrumbs/[...segments]`).** Used first, then replaced after the stale-slot behavior in finding 5. Remains a valid pattern to re-test on later Next.js versions.
7. **Imperative `confirm()` service with a global provider.** Rejected: hidden global state and harder to test; controlled dialogs are explicit.

## Consequences

- Generated apps get server-first shells and shared components with no new packages; the template home page is unchanged.
- Contributors re-running `shadcn add sidebar` must re-apply the documented local changes.
- `pnpm validate:standalone` asserts `/showcase` and `/showcase/dashboard` return 404 and that `src/app/showcase` is absent.
- Behavioral component tests (Testing Library, Playwright) remain deferred to P13; P5 relies on pure-function tests, contrast tests, lint fixtures, and recorded browser checks ([Layouts Guide §11](../guides/layouts.md#11-accessibility)).

## Trade-offs

- Three more owned primitives to maintain (the sidebar is about 700 lines) in exchange for an accessible, well-known sidebar.
- One JavaScript media query (the sidebar's mobile switch) in an otherwise CSS-first responsive design.
- Client-derived header breadcrumbs cannot use server-only data; pages that need it render breadcrumbs through `PageHeader`.
