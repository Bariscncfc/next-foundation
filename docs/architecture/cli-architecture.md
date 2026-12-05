# CLI Architecture

> **Status:** `create-next-foundation` end-to-end in P19–P20. `next-foundation-cli add` / `list` delivered in P21. `generate` / `doctor` delivered in P22 (module-aware schematics + read-only diagnostics). Both CLIs sit on `@next-foundation/generator-core`.

## 1. Two-Package CLI Model

Next Foundation separates greenfield bootstrapping from day-2 project evolution ([ADR-0008](../adr/0008-cli-and-generator-separation.md)):

| Package | Execution Context | Primary Commands | Runtime Footprint |
| :--- | :--- | :--- | :--- |
| `create-next-foundation` | Outside any project (creates a new directory) | `create-next-foundation [project-directory]` | Ephemeral (`npx` / `pnpm create` / `bunx`) |
| `next-foundation-cli` | Inside an existing Next Foundation project | `add`, `generate`, `doctor` | Ephemeral (`npx` / `pnpm dlx`) or optional `devDependency` |
| `@next-foundation/generator-core` | Internal library imported by both CLIs | Programmatic APIs only | Bundled/installed as dependency of the CLIs |

**Crucial Invariant:** Neither CLI is ever required to run `next dev`, `next build`, or `next start` in a generated application.

---

## 2. Planned Public Command Contracts

### 2.1 Project Creation (`create-next-foundation`)

```bash
# Interactive setup wizard (@clack/prompts)
npx create-next-foundation@latest my-project
pnpm create next-foundation@latest my-project

# Non-interactive profile creation
npx create-next-foundation my-project --template enterprise --pm pnpm

# Profile + custom module additions
npx create-next-foundation my-project --template minimal --features auth,i18n,query,docker
```

#### Options (`create-next-foundation`) — P19

| Flag | Alias | Description | Default |
| :--- | :--- | :--- | :--- |
| `[project-directory]` | — | Target directory name or relative path (`.` allowed only if empty) | Prompted in interactive mode |
| `--template <profile>` | `-t` | Profile preset: `minimal` \| `enterprise` \| `saas` \| `public-web` | Prompted (`minimal` with `--yes`) |
| `--features <list>` | `-f` | Comma-separated module IDs to include in addition to the profile | Profile defaults |
| `--pm <manager>` | — | Package manager: `pnpm` \| `npm` \| `yarn` \| `bun` | Auto-detected from invoking agent, fallback `pnpm` |
| `--yes` | `-y` | Accept defaults and run non-interactively without prompts | `false` |
| `--dry-run` | — | Print planned directory tree, modules, and dependencies without writing files | `false` |
| `--skip-install` | — | Generate files without running package manager install | `false` |
| `--skip-git` | — | Skip `git init` in the target directory | `false` |
| `--verbose` | — | Enable detailed diagnostic output | `false` |
| `--help` | `-h` | Display command usage and exit `0` | — |
| `--version` | `-v` | Display exact CLI & bundled template version and exit `0` | — |

---

### 2.2 Day-2 Development CLI (`next-foundation-cli`)

```bash
# Install composable modules into an existing project
npx next-foundation-cli add auth
npx next-foundation-cli add docker

# Scaffold architectural units following project conventions
npx next-foundation-cli generate feature users
npx next-foundation-cli generate component ProductCard
npx next-foundation-cli generate hook useProducts
npx next-foundation-cli generate service productService
npx next-foundation-cli generate store sidebar --feature users
npx next-foundation-cli generate schema order --feature users
npx next-foundation-cli generate query items --feature users
npx next-foundation-cli generate page about --path marketing/about

# Validate project structure, env schema, boundaries, and installed module health
npx next-foundation-cli doctor
npx next-foundation-cli doctor --json
```

#### Subcommand Specifications

- **`add <modules...>`**
  - Resolves one or more module IDs (e.g., `add auth rbac`), checks `next-foundation.json`, computes missing transitive `requires`, checks conflicts and modified files, applies staged file/config updates, installs new packages, and updates `next-foundation.json`.
  - Supports `--dry-run`, `--skip-install`, `--pm <manager>`, `--yes` (never overrides modified user files; fails safely on conflict).
- **`generate <schematic> <name>`** (alias: `g`)
  - Schematics: `feature`, `component`, `hook`, `service`, `store`, `schema`, `query`, `page` (see [`generators/README.md`](../../generators/README.md)).
  - `feature <name>` — Normalizes `<name>` to `kebab-case` and scaffolds `src/features/<name>/` (`components/`, `schemas/`, `types/`, `index.ts`), adapting to `api` / `query` / `testing` when installed.
  - `component <Name>` — `kebab-case.tsx` exporting `PascalCase` in `src/components/shared/` (or `--feature`); Server Component by default (`--client` for Client Components).
  - `hook <useName>` — Enforces `use*` prefix; `src/hooks/` or `--feature` colocated; optional testing stub.
  - `service <serviceName>` — `src/services/<name>.service.ts`; binds `HttpClient` when `api` is installed.
  - `store <name>` — Requires `zustand`; `src/stores/` or `--feature`.
  - `schema <name>` — Zod schema under `src/schemas/` or `--feature`.
  - `query <name>` — Requires `query` + `--feature`; emits keys + `queryOptions` under the feature `api/` folder.
  - `page <name>` — App Router `page.tsx` (`[locale]/` when `i18n` is installed); optional `--path` and `--feature`.
  - Shared flags: `--dry-run`, `--cwd`, `--feature`, `--client` (component), `--path` (page). Never overwrites existing files; path traversal is rejected (`exit 3`).
- **`doctor`**
  - Read-only diagnostic command (`--json` for CI). Exit `0` when healthy (warnings allowed); exit `2` when errors are present. No automatic fixes; never prints env secret values.
  - Checks: Node.js & package manager compatibility, `next-foundation.json` integrity / CLI version skew, required files & packages for installed modules, TypeScript `strict`, `.env.example` key coverage + `NEXT_PUBLIC_` scope, lightweight cross-feature import scan.

---

## 3. Execution Modes, Conventions & Exit Codes

### Interactive vs Non-Interactive Mode

- **Interactive Mode:** Enabled when `process.stdout.isTTY && !process.env.CI` and neither `--yes` nor complete non-interactive flags were passed. Uses `@clack/prompts` for accessible keyboard navigation, multi-select module pickers, and clear step spinners.
- **Non-Interactive / CI Mode:** Automatically activated when `CI=true`, stdout is non-TTY, `--yes` is passed, or `--template` is provided with all required arguments. **Never hangs waiting for stdin in non-TTY environments**—missing required arguments immediately fail with exit code `2` and a clear flag hint.

### Standardized Exit Codes

| Exit Code | Meaning | Example Trigger |
| :---: | :--- | :--- |
| `0` | Success | Project created, module added, `--dry-run` completed, `--help`, `doctor` healthy |
| `1` | Unexpected internal error | Unhandled exception in generator runtime |
| `2` | Invalid arguments or validation error | Unknown `--template`, conflicting modules, invalid identifier, `doctor` found errors |
| `3` | Filesystem safety abort | Target directory non-empty, user-modified file collision in non-interactive mode, path traversal blocked |
| `4` | External tool / install failure | Package manager install exited non-zero, `git init` failed |
| `130` | User cancellation | User pressed `Ctrl+C` / `Esc` during interactive prompt (clean teardown, no stack trace) |

### Dry-Run Behavior (`--dry-run`)

- Runs full manifest discovery, DAG dependency resolution, compatibility checks, and target collision checks against the real filesystem **read-only** (P19 uses `composeProject({ dryRun: true })`).
- Outputs a categorized summary:
  - Modules to be installed (explicit + transitive `requires`)
  - Module files planned for creation
  - `package.json` dependencies and devDependencies to merge
- Performs **zero** file writes, directory creations, or package manager calls.
- Outside `--dry-run`, the CLI confirms the plan (unless `--yes`), then runs `composeProject` writes, optional package-manager install, and optional `git init`.

### Error Reporting

- Errors always report **what failed**, **why it failed**, and **how to fix it** (e.g., `"Target directory './my-project' already exists and is not empty. Choose a new directory name or empty the directory first."`).
- Stack traces are hidden by default for user/validation errors (`exit 2`, `3`, `4`) and shown only on internal bugs (`exit 1`) or when `--verbose` / `DEBUG=next-foundation*` is set.
- Never log environment secret values in diagnostic or error output.

---

## 4. Package Manager & Cross-Platform Compatibility

### Package Manager Detection & Support

1. **Explicit Flag:** `--pm pnpm|npm|yarn|bun` always wins.
2. **Existing Project Lockfile (`next-foundation-cli`):** Detects `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, or `bun.lock` / `bun.lockb` (plus `packageManager` field in `package.json`).
3. **Invoking User Agent (`create-next-foundation`):** Parses `process.env.npm_config_user_agent` (so `pnpm create next-foundation` defaults to `pnpm`, `npx` defaults to `npm` or prompts if interactive, `bunx` defaults to `bun`).
4. **Compatibility Goal:** `pnpm` is the primary reference package manager; `npm`, `yarn` (Classic & Berry `nodeLinker: node-modules`), and `bun` are supported through an abstracted `PackageManagerAdapter` (`install`, `add`, `runScript` formatting). Verified matrix and CI cells: [CLI compatibility guide](../guides/cli-compatibility.md) (P23).

### OS Compatibility (Windows, macOS, Linux)

- Spawn external binaries (`pnpm`, `npm`, `git`) safely via cross-platform argument arrays without unsanitized shell interpolation. On Windows, package managers are launched as `cmd.exe /d /s /c <manager> …` so Node does not hit CVE-2024-27980 `EINVAL` on `.cmd` shims or DEP0190 from `shell: true`.
- Use `node:path` and `node:fs/promises` exclusively; never invoke Unix-only shell utilities (`rm -rf`, `cp -r`, `chmod` assumptions).
- Validate path lengths and reserved filenames on Windows.

---

## 5. Template Distribution & Offline Support

Per [ADR-0009](../adr/0009-template-versioning-and-distribution.md):

- **Never Fetch Unversioned GitHub Branches:** Neither CLI may `git clone` or fetch tarballs from `github.com/.../main`. Unversioned remote templates break reproducibility, fail behind corporate firewalls, and drift out of sync with CLI logic.
- **Bundled Versioned Assets:** During the monorepo build/release step (`prepack`), `templates/base`, `profiles/`, `modules/`, and `generators/` are validated and packaged directly inside `@next-foundation/generator-core` (or a lockstep-versioned `@next-foundation/templates` asset tarball pinned to the exact same semver).
- **Offline Generation:** When the CLI package is cached locally (or invoked with `--skip-install` / an offline pnpm store), full project creation, module file installation, and code generation work **100% offline** with zero network calls.

---

## 6. Generated Project Metadata (`next-foundation.json`)

Generated projects contain a small, human-readable manifest at the repository root:

```json
{
  "version": "0.5.0",
  "profile": "saas",
  "packageManager": "pnpm",
  "modules": ["auth", "theme", "ui"],
  "createdAt": "2026-01-01T00:00:00.000Z",
  "files": [
    { "path": "src/providers/app-providers.tsx", "sha256": "…" }
  ]
}
```

- **Dev-Time Only:** `next-foundation.json` is never imported by `src/` or `next.config.ts`.
- **Safe Ejection:** If a team decides to stop using `next-foundation-cli`, deleting `next-foundation.json` has zero effect on the Next.js application's build, tests, or production runtime.

---

## 7. Local CLI Development & Testing Strategy

During monorepo development (P19–P23):

1. Build/watch CLI packages with fast TypeScript bundling (`tsup` / native TS execution in dev).
2. Execute CLIs locally against disposable temp directories (outside the monorepo workspace root so `pnpm` workspace hoisting does not mask missing dependencies in generated apps!).
3. Contract suites in `quality-fixtures/create-cli*.test.mjs` and `dev-cli.test.mjs` cover parsing, dry-run, failure/rollback, and focused packed-tarball checks.
4. P23 harness: `pnpm test:cli-integration` (offline pack/lifecycle) and `pnpm validate:cli-integration` (install/build/runtime smoke + CI matrix). Interactive prompts are gated by TTY/`CI`; cancellation is covered via `AbortSignal` (exit `130`) and non-interactive missing-input failures that must not hang.
