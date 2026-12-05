# Open Source

How Next Foundation is licensed, attributed, and contributed to.

| Topic | Location |
| :--- | :--- |
| License | [MIT `LICENSE`](../../LICENSE), [ADR-0027](../adr/0027-mit-license-selection.md) |
| Contributing | [CONTRIBUTING.md](../../CONTRIBUTING.md) |
| Security reports | [SECURITY.md](../../SECURITY.md) |
| Changelog | [CHANGELOG.md](../../CHANGELOG.md) |
| Releases | [Release Strategy](./release-strategy.md), [ADR-0028](../adr/0028-npm-trusted-publishing.md) |
| Conduct / PRs | [Git Workflow](./git-workflow.md), `.github/pull_request_template.md` |

## License compatibility (P24)

`pnpm licenses list` on the workspace showed a permissive set (`MIT`, `ISC`, `Apache-2.0`, `BSD-*`, plus transitive `Python-2.0` for `argparse`). No GPL/AGPL/SSPL/BUSL packages were found. This is compatible with distributing Next Foundation under MIT.

Generated applications install their own dependency trees from the npm registry; consumers should run their own license scans on production lockfiles.

## Package visibility

| Package | Intended visibility |
| :--- | :--- |
| `create-next-foundation` | Public (publishable; first registry cut pending approval) |
| `next-foundation-cli` | Public (publishable; first registry cut pending approval) |
| `@next-foundation/generator-core` | Public (publishable; first registry cut pending approval) |
| `@next-foundation/config` | Internal monorepo config (`private`; Changesets-ignored) |

Registry probes (P25): names available. Creating the `@next-foundation` npm org and Trusted Publisher bindings remains a maintainer **blocker** before the first scoped publish.
