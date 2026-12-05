# Troubleshooting

Common create / day-2 / generated-app failures. CLI contracts: [CLI Reference](./cli-reference.md). Compatibility limits: [CLI Compatibility](./cli-compatibility.md).

---

## Creation (`create-next-foundation`)

| Symptom | Likely cause | What to do |
| :--- | :--- | :--- |
| Exit `3` immediately | Target directory exists and is non-empty | Choose an empty path or remove leftovers |
| Exit `2` on `--template` / `--features` | Unknown profile or `storybook`/`openapi` | Use `minimal` \| `enterprise` \| `saas` \| `public-web`; omit stubs |
| Exit `4` after files appear | Package manager install failed | Fix registry/network/`--pm`; rerun install in the project (files are kept) |
| Hangs in CI | Waiting for TTY prompts | Pass `--yes` and explicit `--template` / `--pm` |
| Wrong package manager | Detection from `npm_config_user_agent` / lockfiles | Force `--pm pnpm\|npm\|yarn\|bun` |

Dry-run first: `create-next-foundation my-app --template minimal --dry-run --yes`.

---

## Day-2 (`next-foundation-cli`)

| Symptom | Likely cause | What to do |
| :--- | :--- | :--- |
| “Not a Next Foundation project” | Missing/invalid `next-foundation.json` | Run from the app root or pass `--cwd` |
| Exit `3` on `add` | Managed file hash mismatch (user edits) | Review the listed paths; restore or re-apply manually — CLI will not overwrite |
| `store` / `query` generate fails | Missing modules | `add zustand` or `add query` (and pass `--feature` for `query`) |
| `doctor` exit `2` | Missing files/packages, env key gaps, boundary issues | Read the report (`--json` in CI); fix manually — doctor never mutates |
| Windows spawn failures | `.cmd` shims / PATH | Use Node 24+, keep argv-based spawn (P23 fixes); prefer `npm`/`pnpm` on PATH |

---

## Generated applications

| Symptom | Likely cause | What to do |
| :--- | :--- | :--- |
| Env validation errors | Required `AUTH_*` / URL vars unset | Copy `.env.example` → `.env.local`; see [Authentication](./authentication.md) / [Security](./security-standards.md) |
| CSP / inline script reports | Nonce vs static CSP mismatch | Default static CSP; set `CSP_MODE=nonce` only when intended ([Security](./security-standards.md)) |
| Docker health fails | App not listening / wrong port | `curl /api/health`; check Compose port mapping ([Deployment](./deployment.md)) |
| Playwright missing browser | Chromium not installed | `pnpm exec playwright install chromium` in the app |
| Accidental `@next-foundation/*` dependency | Manual package.json edit | Remove it — generated apps must stay CLI-free at runtime |

---

## Monorepo maintainers

| Symptom | Likely cause | What to do |
| :--- | :--- | :--- |
| Playground missing | Not materialized | `pnpm playground:materialize` then `pnpm install` |
| Architecture fixtures fail | Stale CLI/generator build | Rebuild generator-core + both CLIs |
| Packed CLI missing assets | Skipped `prepack` / `bundle:assets` | `pnpm --filter @next-foundation/generator-core build` |
| Audit noise (moderate/low) | Transitive OTel / minimatch | Tracked in [P24 checklist](../audits/p24-release-readiness.md); high/critical must be zero |

More gates: [Engineering Standards](./engineering-standards.md), [Git Workflow](./git-workflow.md).
