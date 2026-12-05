# Contributing

Thanks for helping improve Next Foundation. This repo is a pnpm monorepo; generated apps must remain ordinary Next.js projects.

## Prerequisites

- Node.js `>=24.11.0` (use `.node-version` → `24.15.0`)
- pnpm `12.23.0` via Corepack (`corepack enable`)

## Setup

```bash
pnpm install --frozen-lockfile
pnpm --filter @next-foundation/generator-core build
node scripts/materialize-playground.mjs
pnpm install --frozen-lockfile
```

## Workflow

1. Branch from latest `main` using the prefixes in [Git Workflow](./docs/guides/git-workflow.md) (`feat/`, `fix/`, `docs/`, …). Never commit directly to `main`.
2. Prefer Conventional Commits (`feat`, `fix`, `docs`, …). Husky + Commitlint enforce the header.
3. For publishable package or template/module changes, add a Changeset (`pnpm changeset`) when user-facing impact warrants it. Releases follow [Release Strategy](./docs/guides/release-strategy.md) (Version Packages PR + `npm-publish` environment approval). Never `npm publish` from a laptop without explicit maintainer approval.
4. Open a PR against `main`. CI must pass.

## Checks

```bash
pnpm check
pnpm run test:dev-cli          # after CLI changes
pnpm run test:cli-integration  # packed offline contracts
```

Do not use `--no-verify`, `@ts-ignore`, or `as any` to silence gates.

## Where to edit

| Change | Location |
| :--- | :--- |
| Base app files | `templates/base` |
| Optional capabilities | `modules/<id>/files` + `module.json` |
| Profiles | `profiles/*.json` |
| Generator / compose | `packages/generator-core` |
| CLIs | `packages/create-next-foundation`, `packages/next-foundation-cli` |
| Docs | `docs/`, root `README.md` |

Regenerate the playground after template/module edits: `pnpm playground:materialize`.

## Architecture rules

Follow [AGENTS.md](./AGENTS.md) and the guides under `docs/`. Significant decisions need an ADR in `docs/adr/`.

## Security

Report vulnerabilities per [SECURITY.md](./SECURITY.md). Never commit secrets or real credentials.

## License

Contributions are accepted under the [MIT License](./LICENSE).
