# ADR-0011: Workspace Toolchain Baseline (Node.js, pnpm, TypeScript, tsup)

## Status

Accepted

## Context

Phase P1 verified the concrete toolchain versions for the monorepo against authoritative registry metadata (`npm view`, nodejs.org release schedule) and empirical installs/builds. Three findings differ from the loose version ranges written in P0 ([Architecture Overview](../architecture/overview.md) §5):

1. **pnpm.** P0 listed `9.x` / `10.x`. At verification time pnpm `12.x` is the `latest` dist-tag and the `10.x` line is no longer the current release line. pnpm 12 denies dependency build scripts by default (`ERR_PNPM_IGNORED_BUILDS`) and cannot be self-installed by a globally installed pnpm 10 through its `packageManager` auto-switch (`ENOEXEC` on the downloaded binary). It runs correctly when provisioned by Corepack.
2. **Node.js.** `tsup@9` requires `^22.18.0 || ^24.11.0 || >=26`, `@changesets/cli@3` requires `^22.11 || ^24 || >=26`, and Next.js `16.x` requires `>=20.9.0`. Node.js `24.x` ("Krypton") and `26.x` ("Lithium") are both LTS lines; Node.js `20.x` reached end-of-life on 2026-04-30.
3. **TypeScript.** `typescript@7` (native compiler) is the `latest` dist-tag but ships **no JavaScript compiler API**. `tsup@9` bundles declaration files through `rollup-plugin-dts`, which requires that API, so `tsup` with `dts: true` fails under TypeScript 7 (`rollup-plugin-dts requires the TypeScript compiler API`). TypeScript `6.0.3` is the final 6.x release and works with `tsup@9`.

## Decision

- **Node.js:** develop and run monorepo CI on Node.js **`24.15.0`** (`.node-version`); workspace and CLI `engines.node` is `>=24.11.0`. P23 verifies published CLIs on Node.js **24.15.0** and **26.x** across Linux/macOS/Windows ([CLI compatibility](../guides/cli-compatibility.md)); Node.js 22 and earlier remain unsupported.
- **pnpm:** pin **`pnpm@12.23.0`** via the root `packageManager` field and require `>=12.23.0 <13` in `engines`. Contributors and CI provision it with **Corepack** (`corepack enable`). `engine-strict=true` in `.npmrc` turns unsupported Node.js/pnpm versions into install errors.
- **Dependency build scripts:** denied by default via `allowBuilds` in `pnpm-workspace.yaml`. Only `esbuild` is affected; its postinstall merely validates a binary already shipped through its optional platform packages, and builds were verified with the script denied.
- **TypeScript:** pin **`~6.0.3`** for workspace tooling (through the pnpm `catalog:`). Revisit TypeScript 7 once `tsup` (or a replacement declaration bundler) supports it, or by adding the `@typescript/typescript6` compatibility package explicitly.
- **Build tool:** `tsup@9` (ESM output, `dts` for libraries, shebang preserved for CLIs). No Turborepo/Nx ([ADR-0001](./0001-monorepo-and-pnpm-workspaces.md)).
- **Shared versions:** dev-tooling versions (`typescript`, `tsup`, `@types/node`) live once in the pnpm `catalog:` in `pnpm-workspace.yaml`.
- **Supply-chain:** pnpm's default `minimumReleaseAge` protection stays enabled; `@changesets/cli` is ranged at `^3.0.3` so installs resolve a sufficiently aged release instead of excluding fresh versions from the policy.
- **Applicability:** this baseline governs the **monorepo tooling only**. Generated applications keep their own versions (Next.js 16, latest stable TypeScript, etc.) and are not affected by the TypeScript pin.

## Alternatives Considered

1. **pnpm 10.x:** matches P0 wording and the globally installed version on the primary dev machine, but is not the current release line.
2. **TypeScript 7 + `@typescript/typescript6` side-by-side:** works but runs two compilers and adds a compatibility shim for a single build step.
3. **`tsdown`/`unbuild`/plain `tsc` for builds:** viable; `tsup` was explicitly selected for P1 and is verified working. Revisit when TypeScript 7 support becomes a priority.
4. **Node.js 26 baseline:** compatible per package metadata but not verified in P1; 24.x is what the project was verified against.

## Consequences

- The repository is reproducible: `.node-version`, `packageManager`, `engines`, `.npmrc`, and the lockfile agree.
- The TypeScript pin must be revisited deliberately; documented here to avoid silent drift to an incompatible major.
- Developers with a global pnpm 10 must use Corepack to get pnpm 12.

## Trade-offs

- Not tracking `typescript@latest` for tooling delays native-compiler speedups in the monorepo (negligible at current package size).
- A narrow Node.js `engines` range (`>=24.11.0`) excludes Node 22 and earlier; P23 confirmed 24.x/26.x rather than expanding downward.

## P3 Update

The TypeScript `6.0.3` pin is no longer limited to monorepo tooling: [ADR-0013](./0013-code-quality-toolchain-and-typescript-6-pin.md) applies the same exact version to the base template and generated apps because typescript-eslint (type-aware linting) does not support TypeScript 7. The `~6.0.3` range in the workspace catalog became the exact version `6.0.3`. This ADR's other decisions (Node.js, pnpm, tsup) are unchanged.
