# ADR-0010: GitHub Flow and Release Strategy

## Status

Accepted (Release automation configured in P25; npm org / Trusted Publisher binding still required before first publish — see [ADR-0028](./0028-npm-trusted-publishing.md))

## Context

Next Foundation progresses through 26 structured engineering phases (`P0`–`P25`) across six milestones (`v0.1.0` → `v1.0.0`) and may be maintained by a solo principal architect or a small core team. Heavy branching strategies such as GitFlow (`main` + `develop` + `release/*` + `hotfix/*`) introduce merge-back drift, stale integration branches, and unnecessary ceremony, while ad-hoc direct pushes to `main` bypass automated CI validation and muddy commit history.

## Decision

Adopt **GitHub Flow** paired with **Conventional Commits**, **Squash Merges**, **Semantic Versioning**, and **Changesets**:

- **`main` is the sole permanent branch** and must remain green and releasable at all times.
- Every phase (`P0`–`P25`), feature, fix, or chore branches off `main` using typed prefixes (`feat/*`, `fix/*`, `refactor/*`, `docs/*`, `chore/*`, `test/*`, `perf/*`, `hotfix/*`).
- All changes merge into `main` via Pull Requests using **Squash Merge** with Conventional Commit titles; merged branches are deleted immediately.
- Required automated CI checks gate merges without requiring a second human approver in solo-maintainer operation.
- Releases follow SemVer (`v0.1.0` through `v1.0.0`) orchestrated by Changesets (`Version Packages` PR → automated npm publish + GitHub Release).
- Ownership and availability of npm package names (`create-next-foundation`, `next-foundation-cli`, `@next-foundation/*`) were probed in **P25** (names available; `@next-foundation` org must still be created). Publishing uses Trusted Publishing per [ADR-0028](./0028-npm-trusted-publishing.md).

## Alternatives Considered

1. **GitFlow (`develop` + `release/*` + `main`):** Rejected—maintaining dual long-lived branches adds merge overhead with zero benefit for versioned CLI/template packages.
2. **Direct Commits to `main` (Trunk Push without PRs):** Fast locally, but skips PR-level diff review, CI status gating, and phase-boundary checkpoints.
3. **semantic-release (Fully Commit-Driven Auto-Publishing on Every Push):** Publishes on every `feat:`/`fix:` merge to `main`, which would prematurely cut dozens of releases mid-milestone instead of intentional, coherent milestone cuts controlled via Changesets.

## Consequences

- `git log --oneline main` reads as a clean, linear changelog where each commit corresponds to one completed phase or well-scoped PR.
- Changesets decouples merging daily PRs into `main` from cutting public npm releases until a milestone is verified and ready.

## Trade-offs

- Squash merging collapses granular intra-branch WIP commits into a single commit on `main`, so large multi-concern PRs must be avoided in favor of phase-scoped, focused PRs.
