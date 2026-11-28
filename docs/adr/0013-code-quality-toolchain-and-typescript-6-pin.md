# ADR-0013: Code Quality Toolchain and TypeScript 6 Pin

## Status

Accepted (Verified in P3)

## Context

Phase P3 adds enforced static quality gates to the monorepo and to the canonical base template. Requirements: ESLint Flat Config, **complete type-aware linting** (floating/misused promises, unnecessary assertions, unsafe operations), architecture boundary enforcement, Prettier, Husky + lint-staged, Commitlint, and CI gates. Verification against registry metadata and empirical installs (Node.js `24.15.0`, pnpm `12.23.0`) found:

1. **typescript-eslint does not support TypeScript 7.** `typescript-eslint@8.74.0` declares `typescript >=4.8.4 <6.1.0`. TypeScript 7 (native compiler) ships no JavaScript compiler API, and type-aware linting depends on it. P2 pinned generated apps to `typescript@^7.0.2` ([ADR-0004](./0004-server-first-nextjs-architecture.md#p2-compatibility-verification)), which makes type-aware rules impossible to run there.
2. **ESLint 10 is not usable yet.** `eslint-config-next@16.4.6` (peer `eslint >=9`) depends on `eslint-plugin-react` (peer `eslint ^9.7` at most) and `eslint-plugin-jsx-a11y` (peer `eslint ^9` at most). ESLint `9.39.x` is the newest line every required plugin supports. pnpm marks `9.x` deprecated in favor of `10.x`; this is accepted and tracked below.
3. **`eslint-plugin-boundaries@7`** exposes a policy-based `boundaries/dependencies` rule (older `element-types`/`entry-point`/`external` rules are deprecated) and is compatible with ESLint 9 flat config.
4. **Plugin runtime behavior discovered empirically:**
   - `eslint-plugin-boundaries` anchors element patterns to `process.cwd()` unless `boundaries/root-path` is set.
   - `eslint-import-resolver-typescript` looks for `tsconfig.json` from `process.cwd()`, so `@/*` aliases silently stay unresolved (and unchecked) when ESLint starts elsewhere.
   - `eslint-plugin-import` parses imported files itself and needs an explicit TypeScript parser (`import/parsers`) for cycle detection in `.ts` files.
   - `simple-import-sort` never reorders side-effect imports within their group.
   - `lint-staged` picks up nested config files, so the monorepo hook must name its config explicitly.

## Decision

### TypeScript

- Pin **`typescript@6.0.3`** (exact) in `templates/base`, in the workspace `catalog:`, and therefore in the generated playground. `6.0.3` is the latest `6.0.x` release and inside typescript-eslint's supported range. This **supersedes the P2 decision to ship `typescript@^7.0.2` in generated apps** and the "monorepo only" scope of [ADR-0011](./0011-workspace-toolchain-baseline.md); both stay as historical records.
- Do not use `@typescript/typescript6` aliases, dual compilers, experimental parser backends, `--force`, or `legacy-peer-deps`. Do not suppress peer warnings. Do not disable type-aware rules to accommodate TypeScript 7.

### ESLint

- ESLint Flat Config on **`eslint@^9.39.5`** only; no `.eslintrc`. The ESLint CLI is used directly (`next lint` is removed).
- **Template (`templates/base/eslint.config.mjs`)** is self-contained: `eslint-config-next` (React, React Hooks, Next.js, Core Web Vitals, jsx-a11y subset, typescript-eslint recommended) + `typescript-eslint` `recommendedTypeChecked` with `parserOptions.projectService` + `eslint-plugin-boundaries` + `import/no-cycle` + a small inline server/client rule + `eslint-plugin-simple-import-sort` + `eslint-config-prettier` (last). It never references the monorepo.
- **Monorepo** uses `@next-foundation/config/eslint` (`nodeConfig`, `workspaceBoundaries`, `importHygiene`) from a single root `eslint.config.mjs`. Package-level boundary rules use `no-restricted-imports`; package manifests are checked by `scripts/check-workspace-deps.mjs`.
- Warnings are not used as a signal: `lint` runs with `--max-warnings 0`, so any warning (including those inherited from `eslint-config-next`) fails the gate.
- Documented exceptions: `@typescript-eslint/require-await` is off because Next.js requires `async` route handlers, Server Actions, and Server Components without `await`; TypeScript already checks those types.

### Formatting, hooks, and CI

- Prettier 3 with `prettier-plugin-tailwindcss` (Tailwind CSS v4 via `tailwindStylesheet`) in the template; the monorepo uses the same options without the plugin. Double quotes (existing and documented convention), `printWidth: 100`. Formatting and linting stay separate tools; Prettier never runs as an ESLint rule. Markdown is not reformatted.
- Husky 9 + lint-staged + Commitlint (`@commitlint/config-conventional`, 11 documented types). Hook installation goes through a guard script (`prepare`) that never fails installation.
- CI runs every gate independently of hooks (`HUSKY=0`); see the [Git Workflow](../guides/git-workflow.md).

## TypeScript 7 Migration (Future Dependency Upgrade)

Upgrading to TypeScript 7 is a **dependency upgrade conditional on official, stable ecosystem support**, not a planned redesign. Proceed only when **all** hold:

1. `typescript-eslint` stable declares TypeScript 7 in its `typescript` peer range **and** its type-aware rules (`projectService`) pass this repository's fixture suites without suppressing peer warnings.
2. `tsup` (or its replacement) can emit `.d.ts` for the library packages with TypeScript 7, or the declaration step is replaced.
3. `next build`, `next typegen`, and `eslint-config-next` are verified against TypeScript 7 for generated apps.

Migration steps: change the catalog and template pins together, reinstall, run `pnpm check` and `pnpm validate:standalone`, update this ADR and [ADR-0011](./0011-workspace-toolchain-baseline.md), and record the result. The same conditional approach applies to **ESLint 10**: upgrade once `eslint-plugin-react`, `eslint-plugin-jsx-a11y`, and `eslint-config-next` declare support, which also removes the `9.x` deprecation notice.

## Alternatives Considered

1. **Keep TypeScript 7 and lint without type information.** Rejected: drops the required type-aware rules.
2. **TypeScript 7 for build plus `@typescript/typescript6` for ESLint.** Rejected: two compilers and an unverified compatibility shim; explicitly excluded.
3. **ESLint 10.** Rejected: required plugins do not declare support, and bypassing peers is not allowed.
4. **`eslint-plugin-import-x` instead of `eslint-plugin-import`.** Rejected: `eslint-config-next` already registers `eslint-plugin-import`; a second import plugin adds weight without new capability.
5. **Biome/oxlint.** Rejected: no `eslint-config-next` parity and no `eslint-plugin-boundaries` equivalent.
6. **Shared config package as the template's ESLint source.** Rejected: generated apps must stay standalone ([ADR-0002](./0002-single-base-template-and-composable-modules.md)).

## Consequences

- Generated applications and the monorepo use one TypeScript version (`6.0.3`), so editor, `tsc`, `next build`, and ESLint agree.
- Type-aware rules, architecture boundaries, cycle detection, and server/client leak detection are enforced and covered by positive and negative fixtures (`quality-fixtures/`), run by `pnpm check:architecture`.
- The TypeScript `next` plugin entry in `tsconfig.json` is active again in editors (it was inert under TypeScript 7).
- ESLint `9.x` shows a deprecation notice during install until the migration above happens.

## Trade-offs

- Generated apps do not get TypeScript 7's native-compiler speedups until the ecosystem catches up.
- Type-aware linting costs a few seconds per run; it is limited to TypeScript source files, and JavaScript/config files are linted without type information.
- Static analysis cannot see dynamic imports with computed specifiers, transitive client-to-server leaks, or runtime cycles through non-static `require`; `server-only` and `next build` cover the server/client case at build time (see [Application Architecture](../architecture/application-architecture.md)).
