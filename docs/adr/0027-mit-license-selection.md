# ADR-0027: MIT License Selection

- **Status:** Accepted (Verified in P24)
- **Date:** 2026-12-05
- **Deciders:** Next Foundation maintainers

## Context

P24 requires an explicit open-source license decision and a third-party license compatibility check before the `v1.0.0` publish pipeline (P25). The repository previously had no root `LICENSE` and no `license` fields on workspace packages.

Direct runtime dependencies of the publishable CLIs and generator (`commander`, `@clack/prompts`, `zod`) and the dominant transitive graph are permissive (`MIT`, `ISC`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`). A single `Python-2.0` transitive (`argparse`, via tooling) is permissive and MIT-compatible. No GPL/AGPL/SSPL/BUSL copyleft packages appear in the audited `pnpm licenses` inventory.

## Decision

1. License the Next Foundation repository and publishable packages under the **MIT License**.
2. Keep a root `LICENSE` file and set `"license": "MIT"` on the root workspace and all `packages/*` manifests.
3. Treat generated applications as ordinary user-owned Next.js projects: they inherit whatever license the consumer chooses; template source is MIT-licensed when redistributed as part of this project.

## Alternatives Considered

1. **Apache-2.0** — Strong patent grant; unnecessary complexity for a template/CLI ecosystem with no known patent risk surface.
2. **BSL / source-available** — Conflicts with the goal of a freely reusable App Router foundation and day-2 CLI.
3. **Unlicensed / deferred** — Blocks responsible npm publishing and contributor clarity.

## Consequences

- Consumers may use, modify, and redistribute under MIT terms with attribution.
- P25 can publish packages with a declared SPDX license without changing the legal posture mid-release.
- Third-party notices remain the responsibility of generated apps for their own dependency trees after install.

## Trade-offs

MIT maximizes adoption and matches the dependency graph, but provides a weaker explicit patent grant than Apache-2.0.
