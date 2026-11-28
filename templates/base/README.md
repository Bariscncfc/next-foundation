# Next Foundation App

A minimal, server-first [Next.js](https://nextjs.org) App Router application created from the Next Foundation base template. It is a standard Next.js project with no runtime dependency on Next Foundation tooling.

## Stack

| Package | Version |
| :--- | :--- |
| Next.js (App Router) | `16.4.6` |
| React / React DOM | `19.3.1` |
| TypeScript | `^7.0.2` (strict) |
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
