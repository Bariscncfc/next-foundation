# Git Workflow

Next Foundation uses **GitHub Flow** ([ADR-0010](../adr/0010-github-flow-and-release-strategy.md))—a streamlined, trunk-based branching model centered around a continuously healthy `main` branch.

---

## 1. Branching Model

- **`main` is the single permanent branch.** Every commit on `main` must pass all applicable quality checks and represent a coherent, releasable state.
- **No permanent environment or integration branches:** Do **not** create long-lived `develop`, `qa`, `staging`, or `uat` branches.
- **Dedicated Phase & Task Branches:** Every roadmap phase (`P0`–`P25`) and every subsequent bugfix or enhancement must be developed on a short-lived branch created directly from the latest `origin/main`.

### Branch Naming Conventions

All working branches must use one of the following prefixes followed by a concise `kebab-case` slug:

| Prefix | Purpose | Example |
| :--- | :--- | :--- |
| `feat/*` | New templates, modules, CLI features, or application capabilities | `feat/p2-core-nextjs` |
| `fix/*` | Bug fixes in templates, modules, generators, or CLIs | `fix/query-hydration-boundary` |
| `refactor/*` | Internal code restructuring without external behavior changes | `refactor/manifest-dag-resolver` |
| `docs/*` | Architecture docs, ADRs, guides, README, roadmap updates | `docs/p0-architecture` |
| `chore/*` | Monorepo tooling, CI pipelines, workspace configs, releases | `chore/p1-monorepo-setup` |
| `test/*` | Test infrastructure, integration matrices, E2E coverage | `test/p13-testing-infrastructure` |
| `perf/*` | Bundle size, caching, or generator execution optimizations | `perf/p12-performance-caching` |
| `hotfix/*` | Urgent production/published-package fixes branched from `main` | `hotfix/cli-windows-path-escape` |

---

## 2. Commit Message Conventions

All commits and squash-merge PR titles must follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<optional-scope>): <imperative-summary>

[optional body explaining "why", not just "what"]

[optional footer(s): BREAKING CHANGE: ..., Closes #...]
```

### Allowed Types
`feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `chore`, `ci`, `build`, `style`, `revert`.

Commitlint (`@commitlint/config-conventional` with this type list and a 72-character header limit) validates every commit message through the `commit-msg` hook, and CI validates the PR title. `style` is for formatting-only changes that do not affect behavior. See [Engineering Standards §7](./engineering-standards.md#7-code-quality-tooling) for hook behavior and bypassing with `HUSKY=0`.

### Recommended Scopes
`architecture`, `workspace`, `base`, `ui`, `api`, `auth`, `rbac`, `query`, `forms`, `i18n`, `seo`, `testing`, `docker`, `modules`, `profiles`, `generator`, `cli`, `release`, `deps`.

### Examples

```text
docs(architecture): define foundation architecture
feat(cli): implement project creation
fix(api): handle request timeout
test(generator): validate module composition
chore(deps): update dependencies
```

### Commit Discipline Rules
- Use the imperative, present tense (`"add"`, `"implement"`, `"fix"`, not `"added"` or `"fixes"`).
- Keep the subject line concise ($\le 72$ characters) without a trailing period.
- Never commit generated build artifacts (`.next/`, `dist/`, `node_modules/`) or real `.env` files.

---

## 3. Pull Request & Merge Policy

1. **No Direct Commits to `main`:** All changes—including documentation and solo-maintainer phases—flow through a Pull Request targeting `main`.
2. **Pull Request Template:** Every PR completes `.github/pull_request_template.md`, documenting the roadmap phase, scope boundaries, architectural alignment, and executed verification steps.
3. **Required CI Gates:** Format, lint, architecture, type-check, and build checks (see [CI Quality Gates](#4-ci-quality-gates)) must pass before merging. The `test` gate joins them when the testing infrastructure exists. **Never bypass failing required checks.**
4. **Solo-Maintainer Review Policy:** Because this repository may be maintained by a single principal engineer, GitHub branch protection **must not** require an external second human reviewer approval that would deadlock solo merges—automated CI status checks, PR self-review, and conversation resolution serve as the merge gates.
5. **Squash Merge Strategy:** Merge pull requests into `main` using **Squash and Merge** with a clean Conventional Commit title so `main` maintains a linear, atomic history (one clean commit per phase or cohesive unit of work).
6. **Branch Hygiene:** Automatically delete feature/phase branches immediately after merging into `main`.

---

## 4. CI Quality Gates

Git hooks are developer conveniences and can be skipped; **the GitHub Actions workflow (`.github/workflows/ci.yml`) runs every required check independently**, with read-only permissions, pinned Node.js (`.node-version`) and pnpm (`packageManager`), no publishing credentials, no `continue-on-error`, and `HUSKY=0` so hooks are never installed in CI.

### Job `Quality gates`

Steps run in dependency order and stop at the first failure:

1. Materialize the playground from `templates/base` (plain `node`, before install).
2. `pnpm install --frozen-lockfile`.
3. `pnpm run format:check` (Prettier: workspace and template).
4. `pnpm run lint` (ESLint: workspace and template, `--max-warnings 0`).
5. `pnpm run check:architecture` (workspace dependency direction, template boundary fixtures, workspace import fixtures, Commitlint fixtures).
6. Focused suites as separate steps so failures are easy to spot: `test:api`, `test:state`, `test:auth`, `test:forms`, `test:data-table`, `test:i18n`, `test:seo`, `test:security`.
7. `pnpm run typecheck`.
8. `pnpm run build`.
9. `pnpm run smoke:cli` (built CLIs: `--help`, `--version`, unknown option).
10. On pull requests: the PR title is validated as a Conventional Commit.

### Job `Security scans`

Checks out the full history (`fetch-depth: 0`), then runs `pnpm audit --audit-level=high` (fails on high and critical advisories) and `gitleaks` over every commit with `.gitleaks.toml` (release archive pinned by version and SHA-256, findings redacted). Exceptions and their rules: [Security Standards](./security-standards.md#6-supply-chain--cli-security).

### Job `Standalone template`

Runs `node scripts/validate-standalone-template.mjs`: installs a copy of `templates/base` outside the repository and verifies lint, format, type-check, build, architecture rules, the absence of workspace dependencies, Git hook lifecycle edge cases, and staged-file/commit-message hook behavior in a temporary Git repository.

### Branch protection

Mark these status checks as **required** on `main` (names are the job names above):

- `Quality gates`
- `Security scans`
- `Standalone template`

Per the solo-maintainer policy, do not require an external approving review. Remote workflow execution has not been verified from a local environment; confirm the first run on GitHub before enabling the required checks.
