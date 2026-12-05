# ADR-0028: npm Trusted Publishing and Release Approval

## Status

Accepted (Configured in P25; first registry publish still requires maintainer npm/GitHub setup)

## Context

P24 left three release blockers: npm name/scope ownership, clearing `private` / setting public `publishConfig`, and an automated release workflow with provenance. Long-lived npm tokens are being restricted industry-wide. Changesets v3 + `changesets/action` v2 support a split select-mode → version → pack → publish flow compatible with GitHub OIDC Trusted Publishing. Fixed-group versioning for the three public packages was already decided in [ADR-0009](./0009-template-versioning-and-distribution.md) and [ADR-0010](./0010-github-flow-and-release-strategy.md).

## Decision

1. Publish exactly three packages publicly: `create-next-foundation`, `next-foundation-cli`, `@next-foundation/generator-core`. Keep `@next-foundation/config` and the repo root `private`.
2. Use Changesets `access: "public"`, fixed group for the three packages, and `ignore: ["@next-foundation/config"]`.
3. Automate releases with `.github/workflows/release.yml` using `changesets/action` v2 sub-actions. Pack/publish via pnpm so `workspace:*` is rewritten.
4. Authenticate publishes with **npm Trusted Publishing (OIDC)** only (`id-token: write` on the publish job). Rely on automatic provenance for public packages from the public GitHub repository; set `publishConfig.provenance: true`.
5. Gate registry writes with GitHub Environment **`npm-publish`** (required reviewers), in addition to merging the Version Packages PR.
6. Treat unscoped CLI names as preferred while registry probes show availability; if npm similarity policy later blocks them, record scoped fallbacks (`@next-foundation/create`, `@next-foundation/cli`) in a follow-up ADR before renaming.

## Alternatives Considered

1. **Granular npm automation tokens in GitHub secrets** — Rejected as the default: expiry, 2FA-bypass deprecation, and leak risk. Retained only as an emergency documented path.
2. **Combined `changesets/action` with broad `id-token: write`** — Rejected; npm and Changesets recommend splitting jobs so OIDC is limited to publish.
3. **Publishing `@next-foundation/config`** — Rejected for v1; it is monorepo engineering config, not a consumer API.
4. **semantic-release on every merge** — Already rejected in ADR-0010; milestone cuts remain intentional.

## Consequences

- Maintainers must create the `@next-foundation` npm org and Trusted Publisher bindings before the first successful scoped publish.
- Provenance requires a public GitHub repository; privatizing the repo would drop attestations.
- Environment approval adds latency to publishes but prevents accidental registry writes from `main` pushes.

## Trade-offs

- Split workflow is more YAML than a single action, but narrows permissions and matches Trusted Publishing guidance.
- First-time package creation on npm may still need a one-off interactive or token publish depending on npm’s UI; afterward CI is OIDC-only.
