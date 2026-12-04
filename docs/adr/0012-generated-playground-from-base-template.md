# ADR-0012: Generated Playground Derived from the Canonical Base Template

## Status

Accepted (verified in P2). The base-only composition and fresh-clone bootstrap are superseded in P16 by [ADR-0026](./0026-p16-composed-playground.md).

## Context

P2 introduces the canonical Next.js application template (`templates/base`, [ADR-0002](./0002-single-base-template-and-composable-modules.md)) and the internal sandbox application (`apps/playground`). Both start as the same Next.js application. Maintaining two hand-edited copies would drift immediately and contradict the single-template principle.

Constraints:

- `templates/base` must stay a standalone application. It is an asset directory, not a workspace package, and must not depend on `workspace:*`/`catalog:` specifiers or internal packages.
- The playground must be a workspace package (`apps/*`) so root `typecheck`/`build` scripts and CI exercise it.
- The full generator engine, module composition, and config merging belong to P16–P20 and must not be pulled forward.

Two P2 empirical findings shape the workflow:

1. **pnpm 12 installs before `pnpm run`.** In a fresh clone, running a root `pnpm run` script before the first install makes pnpm install dependencies automatically. When the playground does not exist yet, that install **prunes the `apps/playground` importer from `pnpm-lock.yaml`**. Invoking the materializer with plain `node` avoids this.
2. **`pnpm install --frozen-lockfile` tolerates a missing playground.** Without the playground the install succeeds (the importer is simply unused), but the playground then has no dependencies until a second install. Materializing first gives a single, reproducible install.

## Decision

- `templates/base` is the **only** source of truth for base application files.
- `apps/playground` is **generated output, ignored by Git** (`/apps/playground/` in `.gitignore`). It is produced by a small dependency-free script, `scripts/materialize-playground.mjs` (root script: `pnpm playground:materialize`).
- The script copies the template using Node.js filesystem APIs only, sets `package.json` `name` to `@next-foundation/playground` (and `private: true`), and writes `apps/playground/.materialized.json` with SHA-256 hashes of every generated file.
- Excluded from copying and from drift detection: `node_modules/`, `.next/`, `out/`, `build/`, `coverage/`, `.turbo/`, `.vercel/`, `.env` and `.env.*` (except `.env.example`), `*.pem`, `*.tsbuildinfo`, `*.log`, `next-env.d.ts`, lockfiles, `.DS_Store`, and `AGENTS.md` (written by `next dev` when it detects an AI coding agent).
- Safety rules:
  - Refuses to run when generated files were edited, unexpected files were added, or `apps/playground` exists without a manifest; `--force` discards those changes. Local env files and build output are never touched.
  - Every path, including paths read from the manifest, is resolved and rejected if it escapes `apps/playground`; symbolic links in the template are rejected and `apps/playground` itself must be a real directory.
  - Output is deterministic (sorted traversal, byte-for-byte copies, stable JSON) and repeated runs are idempotent.
- The playground's dependencies are recorded in the root `pnpm-lock.yaml` (importer `apps/playground`), so the lockfile is tracked and frozen installs are reproducible.
- **Fresh clones and CI** run `node scripts/materialize-playground.mjs` **before** `pnpm install --frozen-lockfile`. The `pnpm playground:materialize` script is for re-syncing after dependencies are installed.

## Alternatives Considered

1. **Tracked, generated playground with a CI drift check:** reviewable diffs, but every template change produces a duplicated diff and contributors must remember to re-sync; it is still a duplicate tree in Git.
2. **Hand-maintained playground:** guaranteed drift; rejected.
3. **Playground imports or symlinks template files:** symlinks are unreliable on Windows and in npm tarballs, and Next.js/Turbopack resolution across package roots adds hidden coupling.
4. **Using `generator-core` to produce the playground:** the engine does not exist until P16–P20; pulling it forward would violate phase scope.

## Consequences

- No duplicated application source is committed; template changes reach the playground with one command.
- Changes made directly in `apps/playground` are disposable by design. Lasting changes go into `templates/base` (and, from P16, `modules/`).
- Contributors must run the materializer once after cloning and again after changing the template (the script reports drift instead of overwriting work).
- When P5–P15 need playground-only demo code that must not ship in the template, this decision is revisited in a new ADR (for example, by layering playground overlays during materialization). **P4 update:** implemented as `playground-overlay/`, an add-only layer copied after `templates/base` and tracked in the manifest ([ADR-0014](./0014-design-tokens-shadcn-and-theming.md)).

## Trade-offs

- An extra setup step in exchange for a single source of truth.
- The playground is not visible in Git history; reviewers review `templates/base` instead.
