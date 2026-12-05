# ADR-0009: Template Versioning and Distribution

## Status

Accepted (Bundling Mechanics Validated in P20)

## Context

Many scaffolding CLIs download templates dynamically from a remote GitHub branch (`degit user/repo#main` or GitHub tarball URLs) at execution time. That approach introduces severe production reliability issues:

- Unversioned `main` branch edits silently break older CLI invocations or CI scripts.
- Corporate networks, air-gapped environments, and GitHub API rate limits cause `npx` scaffolding failures.
- Offline project generation (`--skip-install` with cached packages) becomes impossible.
- Module manifests and `@next-foundation/generator-core` schema expectations can drift out of lockstep.

## Decision

Distribute **explicitly versioned template, profile, module, and schematic assets** synchronized 1:1 with the CLI release version:

- Never fetch unversioned remote Git branches (`main` / `HEAD`) at runtime.
- Package `templates/base`, `profiles/`, `modules/`, and `generators/` directly into the published `@next-foundation/generator-core` npm tarball during the `prepack` build pipeline (handling `.gitignore` → `_gitignore` file-renaming so `npm pack` never strips template `.gitignore` files).
- Lock `create-next-foundation`, `next-foundation-cli`, and `@next-foundation/generator-core` to exact matching versions per release via Changesets fixed groups.
- Record `foundationVersion` and per-module versions inside the generated project's `next-foundation.json` so `next-foundation-cli` can detect version skew and warn clearly if an incompatible CLI version is invoked.
- Exact `npm pack` tarball size and asset-copy mechanics were verified in **P20** (`scripts/bundle-generator-assets.mjs`, `packages/generator-core/assets`, packed-tarball tests).

## Alternatives Considered

1. **Download Tarball from GitHub `main` Branch:** Rejected—non-deterministic, breaks offline usage, and couples CLI reliability to GitHub availability.
2. **Download Version-Tagged GitHub Release Tarballs (`vX.Y.Z`):** Preserves version determinism, but still requires GitHub network access beyond the npm registry (often blocked behind enterprise npm proxies like Artifactory/Verdaccio) and breaks offline cached execution.
3. **Separate `@next-foundation/templates` npm Package:** Viable fallback if asset size ever grows large, and functionally equivalent because npm proxies cache it alongside the CLI; kept as a documented evolution option if tarball size warrants splitting in P20.

## Consequences

- `npx create-next-foundation@0.5.0` is 100% deterministic forever—running it today or two years later yields the exact same template and module assets.
- Works seamlessly behind enterprise npm registries and supports offline file generation once the CLI package is cached.

## Trade-offs

- Template text fixes require publishing a patch release (`0.5.1`) to npm rather than mutating a Git branch in place—which is an intentional engineering safeguard rather than a drawback.
