# ADR-0001: Monorepo and pnpm Workspaces

## Status

Accepted (Verified in P1)

## Context

Next Foundation comprises tightly coordinated yet distinct deliverables: a live development sandbox (`apps/playground`), two user-facing CLIs (`create-next-foundation` and `next-foundation-cli`), a shared generation engine (`@next-foundation/generator-core`), internal configuration presets (`@next-foundation/config`), a canonical Next.js base template, composable modules, and end-to-end integration tests.

Developing these across separate repositories would require publishing intermediate canary versions to test template or manifest changes against the CLIs, introducing version drift and high coordination overhead. At the same time, generated user projects must be tested without accidental dependency leakage from hoisted root `node_modules`.

## Decision

Organize `next-foundation` as a single monorepo managed with **pnpm Workspaces** (`pnpm-workspace.yaml`).

- `apps/*` and `packages/*` are linked via `workspace:*` protocol dependencies during local development.
- `pnpm` is selected for its content-addressable store, fast deterministic installs, and strict non-flat `node_modules` layout that catches undeclared ("phantom") dependencies early.
- Task orchestration starts with native `pnpm -r` workspace scripts in P1 (avoiding premature build-system complexity unless workspace scale later justifies a task runner).
- Node.js LTS and pnpm workspace configuration compatibility was verified in **Phase P1**; the selected versions and the resulting adjustments are recorded in [ADR-0011](./0011-workspace-toolchain-baseline.md).

## Alternatives Considered

1. **Polyrepo (Separate repos for template, generator, and CLIs):** Rejected due to cross-repo release friction and inability to atomically validate template + CLI changes in a single PR.
2. **npm or Yarn Workspaces:** Viable, but `npm` hoists dependencies flatly by default—masking missing `package.json` declarations inside templates/packages—and Yarn Berry PnP conflicts with standard Next.js expectations unless configured in `node-modules` mode.
3. **Heavy Monorepo Orchestrators Immediately (Nx / Turborepo from Day 1):** Deferred; with four small TypeScript packages and one playground app, native `pnpm` filtering keeps configuration minimal until build graph caching becomes a measured bottleneck.

## Consequences

- Template edits, manifest changes, CLI updates, and integration tests land atomically in a single pull request.
- Strict symlinked `node_modules` prevents packages from accidentally importing undeclared transitive dependencies.
- Integration tests that generate sample applications must run in temporary directories **outside** the monorepo workspace root so `pnpm` workspace traversal does not interfere with standalone project verification.

## Trade-offs

- Contributors must install a compatible `pnpm` version (enforced via `corepack` / `packageManager` field) rather than using bare `npm` inside the Next Foundation repository itself (note: generated end-user projects still support `pnpm`, `npm`, `yarn`, and `bun`).
