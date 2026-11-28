# Next Foundation App

A minimal, server-first [Next.js](https://nextjs.org) App Router application created from the Next Foundation base template. It is a standard Next.js project with no runtime dependency on Next Foundation tooling.

## Stack

| Package | Version |
| :--- | :--- |
| Next.js (App Router) | `16.4.6` |
| React / React DOM | `19.3.1` |
| TypeScript | `6.0.3` (strict, exact pin) |
| ESLint (flat config) / typescript-eslint | `^9.39.5` / `^8.74.0` |
| Prettier (+ Tailwind class sorting) | `^3.10.1` |
| Tailwind CSS (PostCSS plugin) | `^4.3.5` |
| Zod (environment validation) | `^4.6.7` |
| Node.js | `>=24.11.0` |

## Getting started

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Other package managers work too (`npm install`, `npm run dev`).

## Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `dev` | `next dev` | Development server with Fast Refresh |
| `build` | `next build` | Production build (includes type checking) |
| `start` | `next start` | Serve the production build |
| `typecheck` | `next typegen && tsc --noEmit` | Generate Next.js route types, then type-check without building |
| `lint` / `lint:fix` | `eslint . --max-warnings 0` / `eslint . --fix` | Lint (architecture boundaries, type-aware rules, imports); warnings fail |
| `format` / `format:check` | `prettier --write .` / `prettier --check .` | Format or verify formatting |
| `check` | format:check → lint → typecheck → build | Every quality gate, stopping at the first failure |
| `prepare` | `node scripts/prepare-hooks.mjs` | Installs Git hooks on install; never fails the install |

## Project structure

```text
src/
├── app/            # App Router routes, layouts, and route-level boundaries
│   ├── layout.tsx        # Root layout (Server Component)
│   ├── page.tsx          # Starter landing page — replace it
│   ├── loading.tsx       # Route loading UI
│   ├── error.tsx         # Route error boundary (Client Component)
│   ├── global-error.tsx  # Root error boundary with its own <html>/<body>
│   ├── not-found.tsx     # 404 page
│   └── icon.svg          # App icon (favicon)
├── config/
│   ├── env.server.ts     # Server-only environment contract (`server-only`)
│   ├── env.client.ts     # Public NEXT_PUBLIC_* environment contract
│   └── parse-env.ts      # Shared Zod validation helper
└── styles/
    └── globals.css       # Tailwind CSS entry point and base styles
```

Import from `src/` with the `@/*` alias, for example `import { serverEnv } from "@/config/env.server"`.

## Code quality

Everything is self-contained and uses only published packages:

- **ESLint flat config** (`eslint.config.mjs`): Next.js Core Web Vitals, React Hooks, accessibility, and type-aware typescript-eslint rules (`projectService`). It also enforces the architecture: layers import only downward, features expose only `index.ts`/`server.ts` and never import each other, import cycles are errors, and Client Components cannot import `server-only` or `*.server.*` modules. To allow a deliberate cross-feature import, add an `allow` policy after the cross-feature `disallow` policy in `eslint.config.mjs`.
- **Prettier** (`prettier.config.mjs`): double quotes, 100 columns, Tailwind class sorting. Import order is handled by ESLint (`simple-import-sort`).
- **Git hooks** (Husky): `pre-commit` runs lint-staged (ESLint + Prettier on staged files), and `commit-msg` runs Commitlint ([Conventional Commits](https://www.conventionalcommits.org): `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `ci`, `build`, `style`, `revert`). Hooks are installed by `prepare` during install and skipped without a Git repository, with `HUSKY=0`, or in CI. After `git init`, run `pnpm run prepare`. Bypass once with `HUSKY=0 git commit ...`. Run `pnpm check` in CI as well; hooks are only a convenience.
- **Editor:** `.editorconfig` and `.vscode/` settings and extension recommendations.
- **TypeScript is pinned to `6.0.3`** because typescript-eslint does not support TypeScript 7 yet. Upgrade only when the ESLint tooling officially supports it.

## Conventions

- **Server Components by default.** Add `"use client"` only to small interactive leaf components.
- **Server secrets** are read only in modules that start with `import "server-only"`, so importing them from client code fails the build.
- **Styling** uses Tailwind CSS v4 with CSS-first configuration in `src/styles/globals.css`. `--background` and `--foreground` follow the user's light or dark color-scheme preference.
- **Fonts** use the system font stack (Tailwind's default `font-sans`), so builds never download fonts. Add `next/font` when the design calls for a custom typeface.
- **AI agent rules.** When `next dev` detects an AI coding agent it writes a managed block to `AGENTS.md`. Commit the file, or set `agentRules: false` in `next.config.ts` to opt out.

## Environment variables

Copy `.env.example` to `.env.local` for local overrides. Local env files are ignored by Git; only `.env.example` is committed.

| Variable | Scope | Required | Description |
| :--- | :--- | :---: | :--- |
| `NODE_ENV` | Server | No | Set by Next.js; validated as `development`, `test`, or `production` |
| `NEXT_PUBLIC_APP_URL` | Public | No | Absolute `http(s)` URL of the deployed app, used as the metadata base |

- Server variables are declared in `src/config/env.server.ts`; public variables in `src/config/env.client.ts`.
- Only non-sensitive values may use the `NEXT_PUBLIC_` prefix. They are inlined into client JavaScript **at build time**, so changing them requires a rebuild.
- Each public variable must be referenced as a literal `process.env.NEXT_PUBLIC_*` expression so Next.js can inline it.
- Validation runs when an env module is first evaluated: during `next build` for prerendered routes, and when the server renders a route at runtime. Invalid values fail with a message that lists variable names and reasons, never the values.
- Empty values are treated as unset.
