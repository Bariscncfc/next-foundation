# Open Source

How Next Foundation is licensed, attributed, and contributed to.

| Topic | Location |
| :--- | :--- |
| License | [MIT `LICENSE`](../../LICENSE), [ADR-0027](../adr/0027-mit-license-selection.md) |
| Contributing | [CONTRIBUTING.md](../../CONTRIBUTING.md) |
| Security reports | [SECURITY.md](../../SECURITY.md) |
| Changelog | [CHANGELOG.md](../../CHANGELOG.md) |
| Releases | [Release Strategy](./release-strategy.md) (automation in P25) |
| Conduct / PRs | [Git Workflow](./git-workflow.md), `.github/pull_request_template.md` |

## License compatibility (P24)

`pnpm licenses list` on the workspace showed a permissive set (`MIT`, `ISC`, `Apache-2.0`, `BSD-*`, plus transitive `Python-2.0` for `argparse`). No GPL/AGPL/SSPL/BUSL packages were found. This is compatible with distributing Next Foundation under MIT.

Generated applications install their own dependency trees from the npm registry; consumers should run their own license scans on production lockfiles.

## Package visibility

| Package | Intended visibility |
| :--- | :--- |
| `create-next-foundation` | Public after P25 |
| `next-foundation-cli` | Public after P25 |
| `@next-foundation/generator-core` | Public after P25 |
| `@next-foundation/config` | Internal monorepo config (remains private unless explicitly published later) |

npm scope and unscoped name ownership remain **unverified** until P25.
