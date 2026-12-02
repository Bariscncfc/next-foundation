# Layouts & Shared Components Guide

How the application shells and shared compositions in `templates/base` (P5) are organized, composed, and extended. Decisions and trade-offs: [ADR-0015](../adr/0015-layout-shells-and-shared-components.md). Primitives and tokens: [Design System Guide](./design-system.md).

---

## 1. What ships in the template

| Path | Contents | Server/Client |
| :--- | :--- | :--- |
| `src/components/layouts/app-shell.tsx` | `AppShell`: skip link, optional header, the single `<main>`, optional footer | Server |
| `src/components/layouts/app-header.tsx` | `AppHeader`: sticky `<header>` with optional slots | Server |
| `src/components/layouts/dashboard-layout.tsx` | `DashboardLayout`, `DashboardBrand` | Server (composes client sidebar parts) |
| `src/components/layouts/sidebar-nav.tsx` | `SidebarNav`: renders `NavGroup[]` with active state | Client |
| `src/components/layouts/public-layout.tsx` | `PublicLayout` | Server |
| `src/components/layouts/public-nav.tsx` | `PublicNav` (desktop bar), `PublicMobileNav` (drawer) | Client |
| `src/components/layouts/auth-layout.tsx` | `AuthLayout`: centered or split screen | Server |
| `src/components/shared/content/` | `PageContainer`, `PageHeader`, `SectionHeader`, `ContentCard` | Server |
| `src/components/shared/feedback/` | `EmptyState`, `ErrorState`, `ForbiddenState`, `LoadingState`, `PageSkeleton` | Server-compatible |
| `src/components/shared/navigation/` | `Breadcrumbs`, `SkipToContent` (server-compatible), `UserMenu` (client) | Mixed |
| `src/components/shared/confirm-dialog.tsx` | `ConfirmDialog` | Client |
| `src/types/navigation.ts` | `NavGroup`, `NavItem`, `NavLink`, `NavMatchMode`, `BreadcrumbEntry` | — |
| `src/utils/navigation.ts` | `isPathActive`, `getActiveHref`, `isActiveLink`, `containsActiveLink`, `filterNavGroups`, `normalizePathname`, `isExternalHref` | Both (pure) |
| `src/components/ui/` | New primitives: `sidebar`, `collapsible`, `breadcrumb` (29 in total) | Mixed |

The route boundaries from P2 (`error.tsx`, `global-error.tsx`, `loading.tsx`) now render `ErrorState` and `LoadingState`. P10 removed the root `loading.tsx` so `notFound()` and redirects keep their status codes ([Internationalization Guide §8](./i18n.md#8-not-found-pages-and-status-codes)); segments add their own. **No new dependencies** were added: the new primitives use `radix-ui` and `lucide-react`, which P4 already installed.

The template has no dashboard, login, or marketing routes. Its home page is unchanged; generated apps add routes and wrap them in a layout. Demonstrations live in the playground only (section 12).

## 2. Choosing a layout

| Layout | Use for | Structure |
| :--- | :--- | :--- |
| `DashboardLayout` | Authenticated application areas | Collapsible sidebar (icon-only when collapsed, a drawer below `md`), sticky header, main content, optional footer |
| `PublicLayout` | Marketing and content pages | Header with brand, a desktop navigation bar and a mobile drawer, actions, main content, footer |
| `AuthLayout` | Sign-in, sign-up, recovery | Centered column; split screen with an `aside` panel from `lg` up |
| `AppShell` + `AppHeader` | Anything else | The frame the other layouts are built on |

Layouts are used from a route segment's `layout.tsx`. They only render what you pass in: no layout fetches data, reads a session, or holds global state.

```tsx
// src/app/(app)/layout.tsx
import { cookies } from "next/headers";

import { DashboardBrand, DashboardLayout } from "@/components/layouts/dashboard-layout";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { appNavigation } from "@/config/navigation";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sidebarState = (await cookies()).get("sidebar_state")?.value;

  return (
    <DashboardLayout
      navigation={appNavigation}
      defaultSidebarOpen={sidebarState !== "false"}
      brand={<DashboardBrand href="/" name="Acme" logo={<Logo />} />}
      themeSwitcher={<ThemeSwitcher />}
    >
      {children}
    </DashboardLayout>
  );
}
```

`src/config/navigation.ts` is an application file you create; the template does not ship one because it has no routes to list. Reading the cookie makes the segment dynamic. Omit it (and `defaultSidebarOpen`) for a static segment that always starts expanded.

## 3. Composition and slots

All layout options are **slots** (`ReactNode` props) or plain data, never render callbacks, so a Server Component layout can pass them across the client boundary.

| Layout | Slots and options |
| :--- | :--- |
| `AppShell` | `header`, `footer`, `skipLink` (default `true`), `mainId`, `className`, `mainClassName` |
| `AppHeader` | `mobileMenuTrigger`, `sidebarToggle`, `brand`, `navigation`, `breadcrumbs`, `actions`, `themeSwitcher`, `userMenu`, `width` (default `full`) |
| `DashboardLayout` | `navigation` (required), `navigationLabel`, `brand`, `sidebarFooter`, `breadcrumbs`, `headerActions`, `themeSwitcher`, `userMenu`, `footer`, `defaultSidebarOpen` |
| `PublicLayout` | `brand` (required), `navigation`, `navigationLabel`, `actions`, `mobileMenuFooter`, `footer`, `width` (default `lg`) |
| `AuthLayout` | `brand`, `aside`, `asidePosition` (`start`/`end`), `footer`, `width` (`sm`/`md`) |

- Every slot is optional except where noted; empty slots render nothing (no empty wrappers).
- **Icons are elements, not components:** `icon: <UsersIcon />`. Component references are functions and cannot be passed from a Server Component to the client sidebar.
- **Theme independence:** layouts never import `next-themes` or the theme switcher (lint rule). Pass `<ThemeSwitcher />` through `themeSwitcher`, or omit it when the `theme` module is absent.
- Pages choose their own width with `PageContainer`; layouts do not constrain page content except `AuthLayout`.

## 4. Navigation

### Contract (`src/types/navigation.ts`)

```ts
type NavLink = {
  title: string;
  href: string;
  icon?: ReactNode;          // an element, e.g. <UsersIcon />
  badge?: string | number;   // also announced to screen readers
  disabled?: boolean;        // rendered as unavailable text, not a link
  external?: boolean;        // inferred for absolute URLs; opens in a new tab
  match?: "exact" | "segment"; // default "segment"
};
type NavItem = NavLink & { items?: readonly NavLink[] }     // a link with children
  | { title: string; href?: undefined; items: readonly NavLink[]; icon?; badge?; disabled? }; // heading-only parent
type NavGroup = { title?: string; items: readonly NavItem[] };
```

Nesting is one level deep (a parent and its links), which is what a sidebar can present accessibly. A parent with its own `href` is a link plus a separate expand button; a heading-only parent is a single expand button.

### Active state

- **Segment matching (default):** `/users` is active on `/users` and `/users/42`, never on `/users-old`. Trailing slashes, query strings, and hashes are ignored. The root `/` matches only itself.
- **Exact matching:** `match: "exact"` for overview pages whose children have their own entries.
- **Most specific wins:** when several links match, only the longest `href` is active (`/settings/billing` rather than `/settings`). Disabled and external links never match.
- `aria-current="page"` marks the exact page; `aria-current="true"` marks the link of the current section on deeper routes. Parents of the active link expand automatically and show the active style while collapsed.
- Pure helpers in `src/utils/navigation.ts` are covered by `quality-fixtures/navigation.test.mjs`.

### Filtering for permissions or feature flags

```ts
import { filterNavGroups } from "@/utils/navigation";

const visible = filterNavGroups(appNavigation, (link) => can(user, permissionFor(link.href)));
```

`filterNavGroups` returns new arrays, drops parents left without links, and drops empty groups. **Hiding a link is a usability measure, never authorization.** Every route, Server Action, and Route Handler must check access on the server (P8). The template ships no RBAC.

## 5. Breadcrumbs

```tsx
<Breadcrumbs items={[{ label: "Users", href: "/users" }, { label: user.name }]} />
```

- Items are explicit; the last item is the current page (`aria-current="page"`). Items without `href` render as text.
- **Labels come from the application.** Never turn route segments or IDs into labels: resolve them with the same data the page uses.
- Below `md`, only the first and last items are shown, with an ellipsis between (`collapseOnMobile`). Labels truncate at `max-w-48` and the list never wraps.
- Parent links use Next.js `Link`. The landmark is labelled "Breadcrumb"; pass `label` when a page renders a second trail.
- Where to render them: `PageHeader breadcrumbs={...}` in the page (simplest, and the page owns its data), or the header `breadcrumbs` slot of a layout. A layout does not re-render per page, so a header trail must be derived on the client from `usePathname()` with an application-owned label map (the playground's `DashboardBreadcrumbs`), or come from a parallel route slot. See the known issue in section 13 before choosing a parallel route.

## 6. Header, sidebar, and responsive behavior

| Width | Dashboard | Public | Auth (split) |
| :--- | :--- | :--- | :--- |
| `< 768px` | Sidebar becomes a drawer opened from the header toggle; header actions should hide non-essential items (`hidden sm:inline-flex`) | Drawer navigation | Panel hidden |
| `768–1023px` | Sidebar visible, collapsible to icons | Navigation bar | Panel hidden |
| `≥ 1024px` | Same | Same | Two columns |

- Responsive behavior is CSS-first (Tailwind breakpoints). The only JavaScript media query is the sidebar's `matchMedia` check that switches between the desktop sidebar and the drawer. It uses `useSyncExternalStore` with a desktop server snapshot, so server and first client render agree.
- **Collapse:** the header toggle, the rail on the sidebar edge, or `Ctrl+B` / `⌘B`. Collapsed items show tooltips; items without an icon show their first letter. Clicking a heading-only parent in icon mode expands the sidebar.
- **Persistence:** the sidebar writes `sidebar_state=true|false` (`path=/`, 7 days, `SameSite=Lax`). Read it in the layout as in section 2 to avoid a flash. The preference is not sensitive and is not read by client code.
- **Drawer:** closes on `Escape`, on the close button, on the overlay, and after following a link; focus is trapped while open and returns to the element that opened it.
- Long labels truncate in the sidebar, header, and breadcrumbs; the header's middle region shrinks first so actions stay visible.
- **Customizing:** change sidebar colors with the `--sidebar*` tokens (`globals.css`, contrast-tested), its width with `SIDEBAR_WIDTH*` in `ui/sidebar.tsx`. For a different structure, compose `AppShell`, `AppHeader`, and the `ui/sidebar` primitives directly instead of adding flags to `DashboardLayout`.

## 7. Content and feedback components

| Component | Purpose | Key props |
| :--- | :--- | :--- |
| `PageContainer` | Horizontal gutters and maximum width | `width` (`sm`, `md`, `lg` default, `full`), `padded` (vertical spacing) |
| `PageHeader` | Page title (`h1`) with optional breadcrumbs, back link, description, actions | `title`, `description`, `breadcrumbs`, `back={{ href, label }}`, `actions` |
| `SectionHeader` | Section title | `title`, `description`, `actions`, `as` (`h2`–`h4`), `headingId` (for `aria-labelledby`) |
| `ContentCard` | Card with a header, body, and footer | `title`, `description`, `action`, `footer`, `as` (`h1`–`h4`) |
| `EmptyState` | Nothing to show yet | `icon`, `title`, `description`, `action`, `as`, `bordered` |
| `ErrorState` | Recoverable failure, `role="alert"` | `title`, `description`, `reference` (an error digest), `onRetry` (Client Components only), `retryLabel`, `action` |
| `ForbiddenState` | Access denied message | Presentational only: it performs **no** authorization check |
| `LoadingState` | Spinner with a label, `role="status"` | `label`, `showLabel` |
| `PageSkeleton` | Page-shaped placeholder, `role="status"` | `cards`, `rows`, `label` |

- `ErrorState` shows generic text and, optionally, the error digest as a reference. **Never pass `error.message` or a stack**: production messages from Server Components are redacted, and client messages can leak internals.
- Pick the heading level that fits the outline with `as` (route boundaries use `as="h1"`).
- `loading.tsx` files use `LoadingState` or `PageSkeleton`; `error.tsx` files use `ErrorState` with `onRetry`.

## 8. `ConfirmDialog`

```tsx
"use client";
const [open, setOpen] = useState(false);

<Button variant="destructive" onClick={() => setOpen(true)}>Delete project</Button>
<ConfirmDialog
  open={open}
  onOpenChange={setOpen}
  variant="destructive"
  title="Delete this project?"
  description="This cannot be undone."
  confirmLabel="Delete"
  pendingLabel="Deleting…"
  onConfirm={async () => { await deleteProject(id); toast.success("Project deleted"); }}
  onError={(error) => setMessage("The project could not be deleted.")}
/>
```

- **Controlled only.** There is no global confirm service; render the dialog next to the action.
- **Pending:** while the promise returned by `onConfirm` is pending, the confirm button shows `pendingLabel` and a spinner, repeated clicks are ignored, and Cancel and `Escape` are blocked (set `allowCancelWhilePending` to allow them; the action is not aborted). For actions tracked by `useTransition` or `useActionState`, pass `pending`.
- **Errors are never swallowed.** If `onConfirm` rejects, the dialog stays open and the error goes to `onError`; without `onError` it is re-thrown as an unhandled rejection so it is visible. Show a generic message, not the raw error.
- On success the dialog closes (`closeOnSuccess={false}` when the caller closes it). `onCancel` runs only when the user dismisses it.
- Focus starts on Cancel, is trapped, and returns to the element that opened the dialog. Buttons use `aria-disabled` while pending so focus is not lost, and a polite status announces the pending label.

## 9. `UserMenu`

`UserMenu` (client) renders an avatar button and a dropdown from props only: `user` (`name`, `email`, `imageUrl`), `items` (links or `onSelect` callbacks), `onSignOut`, `signOutLabel`, `label`. It reads no session. In P8, a server layout loads the session and passes the user and a sign-out Server Action or callback through the `userMenu` slot. The playground uses a fake user.

## 10. Server and client boundaries

- **Server:** `AppShell`, `AppHeader`, `DashboardLayout`, `PublicLayout`, `AuthLayout`, the content components, `Breadcrumbs`, `SkipToContent`, and the feedback components (`ErrorState` accepts `onRetry` only from a Client Component caller).
- **Client leaves:** `SidebarNav` (`usePathname`), `PublicNav` / `PublicMobileNav`, `UserMenu`, `ConfirmDialog`, and the `ui/sidebar` primitives (`SidebarProvider` holds the open state).
- **Route content stays on the server.** `children` passed through `SidebarProvider` (a Client Component) remain Server Components: verified in the playground by importing the `server-only` environment module from a page rendered inside the dashboard layout.
- `DashboardLayout` needs the root `TooltipProvider` (already in `src/app/layout.tsx`).

## 11. Accessibility

Target: WCAG 2.2 AA. This is a target, not a compliance claim; see the validation scope below.

- One `<header>`, `<main id="main-content">`, and `<footer>` per page; navigation landmarks are labelled ("Main", "Breadcrumb", "Footer").
- `SkipToContent` is the first focusable element and moves focus to `<main>` (`tabIndex={-1}`).
- Icon-only controls have accessible names ("Toggle Sidebar", "Open menu", "Account menu", "Change theme"); badges are announced (", 4"); external links announce "(opens in a new tab)"; disabled links are `role="link"` with `aria-disabled`.
- Overlays (drawer, dialogs, menus) trap focus, close on `Escape`, and restore focus to their opener.
- Spinners stop under `prefers-reduced-motion`; sidebar colors meet 4.5:1 for text and 3:1 for the focus ring (tested).

**Validated in P5** (playground production build, Chromium, light and dark):

- No horizontal overflow on 12 routes at 375, 768, 1024, and 1440 px (48 combinations, sidebar expanded).
- Sidebar: collapse to icons, tooltips with `aria-describedby`, cookie persistence across reloads with server-rendered collapsed state, active state on `/users-old` versus `/users`, nested sections expanding on navigation.
- Drawer at 375 px: opens as a labelled dialog, traps focus, closes on `Escape` and on link navigation, and returns focus to the toggle.
- Public drawer: same checks; desktop bar hidden below `md`.
- `ConfirmDialog`: duplicate confirmations ignored (four clicks, one action), Cancel and `Escape` blocked while pending, rejection keeps it open with an inline error and re-enables confirm, focus restored after Cancel, `Escape`, success, and failure.
- Skip link moves focus to `<main>`.
- No hydration warnings or dev-overlay issues on 15 routes at 375 and 1280 px (development server).

**Not validated:** screen readers, Firefox and Safari, Windows High Contrast, automated axe scans, and real keyboard `Tab` order (the automated browser had no OS focus, so focus was driven programmatically; for the same reason the skip link's visible-on-focus style was verified in CSS, not on screen). Component tests arrive with P13.

## 12. Showcase (playground only)

`playground-overlay/src/app/showcase/` is copied into `apps/playground` and never into generated apps (`pnpm validate:standalone` asserts `/showcase` returns 404 and is absent).

```bash
pnpm playground:materialize && pnpm dev   # then open http://localhost:3000/showcase
```

| Route | Demonstrates |
| :--- | :--- |
| `/showcase/dashboard/**` | `DashboardLayout` with nested, disabled, badged, external, and `/users-old` items; header breadcrumbs; user menu; persisted sidebar |
| `/showcase/public/**` | `PublicLayout` with active links, call to action, mobile drawer, footer |
| `/showcase/auth`, `/showcase/auth/split` | `AuthLayout` centered and split |
| `/showcase/components` | Content and feedback components, error retry, `ConfirmDialog` variants (default, async destructive, failing) |

Demo data (fake users and navigation) lives in `showcase/_data/demo.tsx`.

## 13. Module boundaries and known issues

**`layouts` module candidate (P16):**

- **Files:** `src/components/layouts/*`, `src/components/shared/{content,feedback,navigation}/*`, `src/components/shared/confirm-dialog.tsx`, `src/types/navigation.ts`, `src/utils/navigation.ts`, `src/components/ui/{sidebar,collapsible,breadcrumb}.tsx`, the `--sidebar*` tokens, and the route-boundary changes in `error.tsx`, `global-error.tsx`, `loading.tsx`.
- **Requires:** `ui` (button, sheet, tooltip, separator, skeleton, input, dropdown menu, avatar, alert dialog, card primitives, tokens, `TooltipProvider`). No package dependencies beyond `ui`'s.
- **Optional:** `theme` (passed in through slots, never imported).
- **Boundary (ESLint):** `src/components/layouts` is its own element. Only `src/app` may import it; features and shared components may not (features render inside layouts, not the reverse). Layouts may import `ui`, `shared`, `hooks`, `i18n`, `lib`, `config`, `types`, `utils`. Fixtures in `quality-fixtures/cases/template/src/components/layouts/` cover both directions.
- **Minimal profile:** only files in `src/components/layouts/` import the sidebar and collapsible primitives, and no route imports a layout, so a minimal app can omit the dashboard pieces (checked by import search; a build without them was not run in P5). The shared content and feedback components depend only on `ui`. The P2 boundaries reference only `ErrorState`/`LoadingState`, which move with whichever module owns them in P16.

**Known issues:**

- **Parallel-route breadcrumbs (Next.js 16.4.6):** a catch-all `@breadcrumbs/[...segments]` slot stopped updating after client navigations that started on a dynamic `settings/[section]` route: the router sent a stale slot path without requesting a refetch, and the server returned no slot data. The playground therefore derives header breadcrumbs on the client. Re-test before adopting the parallel-route pattern.
- shadcn's `Sidebar` and Radix dialogs restore focus only to a Radix `Trigger`. `SidebarTrigger` and controlled dialogs have none, so the local `sidebar.tsx` and `ConfirmDialog` restore focus to the element that had it when they opened. Keep this when re-running `shadcn add sidebar` (the file header lists every local change).
- Radix moves initial focus to the first non-link control in a dialog, so the drawer focuses the first expandable item (or the close button) rather than the first link.
