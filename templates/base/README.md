# Next Foundation App

A standalone Next.js App Router application with React, strict TypeScript, Tailwind CSS and Zod. Requires Node.js 24.11 or newer.

Run `pnpm install` and `pnpm dev`, then open http://localhost:3000. No environment variables are required; see `.env.example` for optional site and security settings.

Run `pnpm check` for formatting, lint, type checking, a production build and performance budgets. `pnpm start` serves the production build. Static CSP preserves prerendering by default; build and serve with `CSP_MODE=nonce` for a per-request policy instead.
