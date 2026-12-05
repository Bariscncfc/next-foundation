# ADR-0002: Single Base Template and Composable Modules

## Status

Accepted (Manifest schema, dependency catalog, and DAG resolution verified in P16; declarative profiles and `resolveProfile` verified in P17; canonical `composeProject` merger verified in P18 — see [ADR-0026](./0026-p16-composed-playground.md))

## Context

Next Foundation targets four distinct project profiles (`minimal`, `enterprise`, `saas`, `public-web`) as well as custom combinations (`--template minimal --features auth,i18n,query,docker`) and post-creation additions (`next-foundation-cli add auth`).

A common starter-kit pattern maintains separate template directories per archetype (`templates/minimal`, `templates/enterprise`, `templates/saas`, `templates/public-web`). However, duplicating entire Next.js codebases causes rapid configuration drift across Next.js/Tailwind upgrades and makes day-2 module installation into existing repositories impossible without maintaining a second copy of every feature.

## Decision

Maintain **one canonical minimal base template** (`templates/base`) and represent all optional capabilities as **declarative, composable modules** (`modules/<id>`).

- Project profiles (`profiles/*.json`) are purely curated presets of module identifiers plus profile metadata—never duplicated Next.js trees.
- Module behavior is declared through static `module.json` manifests (dependencies, file operations, structured config mutations, env vars, compatibility checks) rather than arbitrary executable install scripts.
- Both `create-next-foundation` and `next-foundation-cli add` execute the same module resolution and composition pipeline.
- Concrete manifest schema ergonomics—particularly multi-module provider composition and conditional bridge files (e.g., `i18n` + `seo`, `api` + `auth`)—are proposals in P0 to be empirically validated in **P16–P18**.

## Alternatives Considered

1. **Separate Full Templates per Profile:** Simpler initial authoring, but O(N) maintenance cost for every security/Next.js patch, combinatorial explosion for custom `--features`, and no path for `next-foundation-cli add`.
2. **Monolithic Kitchen-Sink Template with Feature Flags or Dead-Code Deletion:** Pruning unselected code from a giant template is fragile, leaves orphaned types/configs behind, and risks shipping unused dependencies.
3. **Imperative Codemod / Shell Scripts per Module:** Flexible, but opaque to `--dry-run`, difficult to verify statically for conflicts, non-idempotent without custom guards in every script, and risky to roll back on failure.

## Consequences

- Security updates, Next.js 16 refinements, and engineering standard improvements in `templates/base` or any module propagate automatically to every profile.
- Every module must be designed with clean boundaries from Milestone 2 (P4–P9) onward so it can be installed independently or alongside sibling modules.

## Trade-offs

- Higher upfront engineering investment in `@next-foundation/generator-core` to handle deterministic provider wrapping, `next.config.ts` composition, and cross-module bridge files cleanly without turning generated code into dynamically wired framework magic.
