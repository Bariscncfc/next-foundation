# ADR-0008: CLI and Generator Separation

## Status

Accepted

## Context

Next Foundation provides two distinct developer entrypoints:
1. **Bootstrapping a new project:** `npx create-next-foundation@latest my-project` (standard npm `create-*` convention).
2. **Evolving an existing project:** `npx next-foundation-cli add <module>`, `generate <schematic>`, and `doctor`.

Both workflows need manifest loading, module DAG resolution, conflict checking, deterministic file generation, config merging, rollback handling, and package manager invocation. Furthermore, generated Next.js applications must remain 100% independent of our tooling at runtime.

## Decision

Split the CLI architecture into **three strictly bounded internal/public packages** and **zero runtime application packages**:

1. **`create-next-foundation`** — Lightweight greenfield CLI entrypoint (`Commander.js` + `@clack/prompts`) focused solely on new-directory creation UX.
2. **`next-foundation-cli`** — Day-2 project CLI entrypoint (`add`, `generate`, `doctor`) operating against `next-foundation.json` in existing projects.
3. **`@next-foundation/generator-core`** — Pure programmatic engine encapsulating manifest parsing, DAG dependency/conflict resolution, staged file operations, config merging, rollback, and package manager execution.
4. **Zero Runtime Coupling:** Generated Next.js applications **never** list `create-next-foundation`, `next-foundation-cli`, or `@next-foundation/generator-core` in `dependencies`.

## Alternatives Considered

1. **Single Combined CLI Package Only (`next-foundation create ...`):** Breaks ecosystem ergonomics (`npm create next-foundation` / `pnpm create next-foundation` requires a package literally named `create-next-foundation`) and bloats the initial `npx` download with day-2 doctor/generator subcommands if unshared.
2. **Duplicate Generation Logic Across Two CLIs:** Guarantees subtle divergence between modules installed at project creation vs modules installed via `next-foundation-cli add`.
3. **Publish a Runtime Framework Package (`@next-foundation/react` / `@next-foundation/next`):** Rejected—turns Next Foundation into a custom wrapper framework, couples user upgrades to our release cadence, and violates our independence guarantee.

## Consequences

- `create-next-foundation` and `next-foundation-cli` remain thin UX shells (<15% of CLI code) that are easy to test and maintain.
- Core manifest resolution, safety checks, and idempotency logic in `@next-foundation/generator-core` can be unit-tested directly in Vitest without spawning child CLI processes for every test case.

## Trade-offs

- Slightly more workspace package ceremony (`3` publishable packages coordinated via Changesets instead of `1`), mitigated by synchronized workspace versioning.
