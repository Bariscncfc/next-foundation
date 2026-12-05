# CLI Reference

Verified against the built CLIs on the P24 audit branch (`create-next-foundation` / `next-foundation-cli` `--help` output). Architecture background: [CLI Architecture](../architecture/cli-architecture.md). Compatibility: [CLI Compatibility](./cli-compatibility.md).

Packages are not on the public npm registry until **P25**. Examples use the eventual `npx` form; locally run `node packages/<pkg>/dist/cli.js …` after `pnpm build`.

---

## 1. `create-next-foundation`

Scaffold a new Next.js app from `templates/base` + selected modules.

```bash
npx create-next-foundation@latest [directory] [options]
```

| Flag | Alias | Description | Default |
| :--- | :--- | :--- | :--- |
| `[directory]` | — | Target directory (`.` only if empty) | Prompted; `.` with `--yes` if omitted |
| `--template <profile>` | `-t` | `minimal` \| `enterprise` \| `saas` \| `public-web` | Prompted (`minimal` with `--yes`) |
| `--features <list>` | `-f` | Comma-separated module ids beyond the profile | Profile defaults |
| `--pm <manager>` | — | `pnpm` \| `npm` \| `yarn` \| `bun` | Auto-detect / `pnpm` |
| `--yes` | `-y` | Non-interactive defaults | `false` |
| `--dry-run` | — | Print plan only (no writes) | `false` |
| `--skip-install` | — | Skip package manager install | `false` |
| `--skip-git` | — | Skip `git init` | `false` |
| `--verbose` | — | Diagnostic output | `false` |
| `--help` | `-h` | Help | — |
| `--version` | `-v` | Package version | — |

Rejected module ids: `storybook`, `openapi` (stubs).

### Exit codes

| Code | Meaning |
| :---: | :--- |
| `0` | Success / help / version / dry-run |
| `1` | Unexpected error |
| `2` | Invalid arguments / validation |
| `3` | Filesystem safety abort (non-empty target, path issues) |
| `4` | Install / `git init` failure (files preserved) |
| `130` | User cancel |

---

## 2. `next-foundation-cli`

Day-2 tooling inside an existing Next Foundation project (`next-foundation.json` required for mutating commands).

```bash
npx next-foundation-cli@latest <command> [options]
```

Global options: `--verbose`, `-h/--help`, `-v/--version`.

### `add [modules...]`

```bash
next-foundation-cli add auth query --yes
next-foundation-cli add docker --dry-run
next-foundation-cli add --help
```

| Flag | Description |
| :--- | :--- |
| `-y, --yes` | Skip confirmation |
| `--dry-run` | Plan only |
| `--skip-install` | Skip dependency install |
| `--pm <manager>` | `pnpm` \| `npm` \| `yarn` \| `bun` |
| `--cwd <path>` | Project root (otherwise walk upward) |
| `--verbose` | Diagnostics |

Resolves transitive `requires`, refuses modified managed files (exit `3`), rolls back on install failure.

### `list`

```bash
next-foundation-cli list
next-foundation-cli list --cwd ../other-app
```

Shows installed vs available modules.

### `generate` (alias `g`)

```bash
next-foundation-cli generate feature users
next-foundation-cli g component ProductCard --client
next-foundation-cli g store sidebar --feature users
next-foundation-cli g query items --feature users
next-foundation-cli g page about --path marketing/about --dry-run
```

| Argument / flag | Description |
| :--- | :--- |
| `<schematic>` | `feature` \| `component` \| `hook` \| `service` \| `store` \| `schema` \| `query` \| `page` |
| `<name>` | Artifact name |
| `--feature <id>` | Colocate under `src/features/<id>/` |
| `--client` | Client Component (`component` only) |
| `--path <route>` | App Router segments (`page` only) |
| `--dry-run` | Plan only |
| `--cwd <path>` | Project root |
| `--verbose` | Diagnostics |

Never overwrites existing files. `store` requires `zustand`; `query` requires `query` + `--feature`. Details: [`generators/README.md`](../../generators/README.md).

### `doctor`

```bash
next-foundation-cli doctor
next-foundation-cli doctor --json
```

| Flag | Description |
| :--- | :--- |
| `--json` | Machine-readable report |
| `--cwd <path>` | Project root |
| `--verbose` | Diagnostics |

Read-only. Exit `0` when healthy (warnings allowed); exit `2` when errors are present. Never prints secret env values.

### Exit codes

Same family as create (`0` / `1` / `2` / `3` / `4` / `130`), with `doctor` using `2` for diagnostic errors.

---

## 3. Related guides

- [Module Catalog](./module-catalog.md)
- [Troubleshooting](./troubleshooting.md)
- [Deployment](./deployment.md)
