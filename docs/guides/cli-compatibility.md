# CLI Compatibility Matrix

Empirical support matrix for published Next Foundation CLIs (`create-next-foundation`, `next-foundation-cli`) after **P23**. Packages are verified from packed tarballs outside the monorepo (same shape as `npm pack` / future `npx` consumers).

---

## 1. Supported runtimes

| Dimension | Supported | Notes |
| :--- | :--- | :--- |
| **Node.js** | `>=24.11.0` (verified **24.15.0**, **26.x**) | Matches package `engines`. Node 22 and earlier are unsupported. |
| **Package managers** | `pnpm` (reference), `npm`, `yarn` (Classic), `bun` (adapter) | Detection via `--pm`, lockfiles, or `npm_config_user_agent`. |
| **Operating systems** | Linux, macOS, Windows | Spawns use argv arrays; on Windows package managers launch via `cmd.exe /d /s /c` (CVE-2024-27980; avoids `shell: true` / DEP0190). |

`bun` is covered by adapter unit contracts and optional local runs when `bun` is on `PATH`. CI does not require Bun.

---

## 2. Risk-based CI matrix

Workflow: [`.github/workflows/cli-compatibility.yml`](../../.github/workflows/cli-compatibility.yml).

The matrix is **bounded** on purpose. Exhaustive OS × Node × PM × profile products are out of scope.

| Cell | Suite | Intent |
| :--- | :--- | :--- |
| Ubuntu · Node 24 · pnpm | `full` | Pack → create → lint / typecheck / build → HTTP smoke → day-2 `add` / `generate` / `doctor` |
| Ubuntu · Node 26 · pnpm | `smoke` | Secondary Node line: pack → offline lifecycle → create+install → lint / typecheck / build → smoke |
| Ubuntu · Node 24 · npm | `pm` | Alternate PM create + install + build |
| Ubuntu · Node 24 · yarn | `pm` | Yarn create with `--skip-install` (adapter + metadata) |
| macOS · Node 24 · pnpm | `smoke` | Darwin path / spawn |
| Windows · Node 24 · npm | `smoke` | Win32 path / `cmd.exe` PM spawn |
| Ubuntu · Node 24 | `offline` | Packaging, security, idempotency, conflicts without generated-app installs |

Representative profiles (`minimal`, `public-web`, `saas`, `enterprise`) are exercised as dry-runs and selective creates; full install verification focuses on `minimal` (plus `public-web` offline create).

---

## 3. Local commands

```bash
# Offline packaging + lifecycle contracts (also in pnpm check:architecture)
pnpm run test:cli-integration

# Risk-tier harness used by CI
pnpm run validate:cli-integration -- --suite offline
pnpm run validate:cli-integration -- --suite smoke --pm pnpm --profile minimal
pnpm run validate:cli-integration -- --suite full
pnpm run validate:cli-integration -- --suite pm --pm npm
```

Prerequisites: build CLIs first (`pnpm --filter @next-foundation/generator-core run build` and the two CLI packages). Network is required to install packed CLI dependencies and (for `smoke` / `full` / `pm` with install) generated app dependencies.

---

## 4. What is covered vs deferred

**Covered in P23**

- Packed tarball contents (assets, `_gitignore`, no leaked `src/`)
- Executable shebang bins; workspace-independent asset roots
- Create / add / generate / doctor lifecycle outside the monorepo
- Non-interactive flags; interactive gates under `CI` / non-TTY
- Cancellation (`AbortSignal` → exit `130`), install failure preservation, add rollback (existing suites), conflicts, idempotency
- Path-traversal and reserved-name security regressions
- Generated apps: lint, typecheck, production build, runtime home smoke

**Not duplicated here**

- Deep composition matrix → `tests/integration/composition-matrix.test.mjs`
- Unit CLI parsing / doctor internals → `quality-fixtures/create-cli*.test.mjs`, `dev-cli.test.mjs`, `generator-*.test.mjs`
- Full standalone template audit → `pnpm validate:standalone`

**Deferred**

- Public npm registry publishing (P25)
- Exhaustive Bun CI cells
- Yarn Berry Plug'n'Play (only `nodeLinker: node-modules` is the compatibility goal)

---

## 5. Related docs

- [CLI architecture](../architecture/cli-architecture.md)
- [ADR-0009 Template versioning](../adr/0009-template-versioning-and-distribution.md)
- [ADR-0011 Toolchain baseline](../adr/0011-workspace-toolchain-baseline.md)
- [Testing strategy](./testing-strategy.md)
