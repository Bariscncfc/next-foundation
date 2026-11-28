# ADR-0014: Design Tokens, shadcn/ui Primitives, and Theming

## Status

Accepted (Verified in P4)

## Context

P4 adds the design system and theme layer to `templates/base`: semantic tokens with WCAG 2.2 AA contrast in light and dark modes, owned shadcn/ui primitives, toasts, and flicker-free light/dark/system theming. The `ui` and `theme` layers must stay separable for the P16 module system, generated apps must remain standalone, and the playground needs a showcase that never ships. Empirical findings with `shadcn@4.23.1`, Tailwind CSS `4.3.5`, Next.js `16.4.6`, and React `19.3.1`:

1. **shadcn 4 initializes Tailwind v4 projects cleanly** (preset `vega` → style `radix-vega`, base color neutral). It generates components on the unified `radix-ui` package and imports `shadcn/tailwind.css` (custom variants such as `data-open:` and accordion keyframes), which makes `shadcn` a required dev dependency of the stylesheet.
2. **The registry ignores the `utils` alias for `cn`.** Generated components always contain `import { cn } from "cn"`, and `init`/`add` add the `cn` npm package and rewrite existing `clsx`/`tailwind-merge` helpers. There is no option to opt out.
3. **Upstream neutral tokens fail WCAG AA in places:** `muted-foreground` on `muted`/`card`, destructive text on its 10–20% tint, and `input`/`ring` against `background` (below 3:1).
4. **The upstream Sonner wrapper imports `next-themes`**, coupling the `ui` layer to the theme layer.
5. **Tailwind scanned prerendered `.next` HTML in the playground** and failed to parse escaped class strings. Tailwind skips Git-ignored paths, but the playground lives inside a directory the monorepo `.gitignore` ignores as a whole, so its own `.gitignore` is not applied.
6. **`next-themes@0.4.6`** works with React 19.3 and the App Router; it needs `suppressHydrationWarning` on `<html>` because its blocking script changes the element's class and style before hydration.

## Decision

- **Primitives:** shadcn/ui (`radix-vega`, RSC, TypeScript, CSS variables, Lucide) with 26 primitives in `src/components/ui/`; `components.json` aliases `utils` to `@/utils/cn`. Only needed components are installed; no other UI library.
- **`cn`:** keep the documented `clsx` + `tailwind-merge` helper at `src/utils/cn.ts`. Generated imports are rewritten to `@/utils/cn`; an ESLint `no-restricted-imports` rule rejects the `cn` package everywhere in `src/` with the fix in its message.
- **Tokens:** OKLCH semantic tokens on `:root`/`.dark`, mapped by `@theme inline`; added `success`, `warning`, and `info` pairs. Values that failed AA were adjusted (`muted-foreground`, `destructive`, `input`, `ring`). Typography, spacing, shadows, transitions, and breakpoints reuse Tailwind's scales; radius is derived from one `--radius`. The system font stack stays (no Inter, no `next/font`), consistent with P2.
- **Contrast is tested:** `quality-fixtures/design-tokens.test.mjs` parses `globals.css` and checks text pairs (4.5:1) and UI pairs (3:1) in both themes; it runs in `pnpm check:architecture`.
- **Theming:** a minimal client `ThemeProvider` around `next-themes` (`attribute="class"`, system default, transitions disabled on change); `<html suppressHydrationWarning>` as a documented narrow exception; a hydration-safe `ThemeSwitcher` in `components/shared`. UI primitives may not import `next-themes` (lint rule); the Sonner wrapper uses tokens instead.
- **Build output exclusion:** `@source not "../../.next"` and `"../../out"` in `globals.css`, so class detection never depends on Git-ignore context. The standalone validator now resolves relative paths and only flags those that leave the app.
- **Showcase:** `playground-overlay/` holds playground-only routes. The materializer copies it after `templates/base`, refuses overlay paths that exist in the template, and records it in the manifest. This implements the overlay anticipated in [ADR-0012](./0012-generated-playground-from-base-template.md).

## Alternatives Considered

1. **Adopt the `cn` package.** Rejected: an extra dependency with the same behavior, it diverges from the documented `clsx` + `tailwind-merge` convention, and the CLI would keep rewriting user utilities.
2. **Keep upstream token values.** Rejected: they fail the WCAG 2.2 AA requirement.
3. **Hand-written theme script instead of `next-themes`.** Rejected: re-implements persistence, system preference, and cross-tab sync that a small, stable library already provides.
4. **Inline `shadcn/tailwind.css` to drop the dev dependency.** Rejected: forks upstream styles that `shadcn add` expects; revisit if the dependency becomes a problem.
5. **Showcase in the template behind a flag, or Storybook.** Rejected: showcase code would ship to every app; Storybook is out of scope until P13.
6. **Rely on `.gitignore` for build-output exclusion.** Rejected: fails when the project sits inside an ignored directory (the playground) or other nested setups.

## Consequences

- Generated apps get 26 owned primitives, AA-verified tokens, toasts, and theming with standard Next.js and published packages only.
- After `shadcn add`, contributors must fix the `cn` import and remove the `cn` package; lint enforces it.
- The `ui` layer builds without the theme layer (verified by removing the provider, switcher, and `next-themes` from a standalone copy).
- `pnpm validate:standalone` now also starts the production server, checks the home page, confirms `/design-system` returns 404, and verifies the shadcn paths.

## Trade-offs

- Nine new direct dependencies (seven runtime, two development) plus transitive Radix packages, in exchange for accessible, owned primitives.
- Adjusted token values differ slightly from upstream shadcn neutral (darker muted text, stronger input borders).
- Token contrast is tested; component-level accessibility tests wait for P13.
