# P25 — Release Pipeline Checklist

Audit date: 2026-12-05 · Branch: `chore/p25-npm-release` · Depends on: P24 merged (PR #30), P23 evidence (PR #29).

Legend: **PASS** · **PASS with notes** · **BLOCKER** (manual before first publish) · **N/A**

---

## 1. Prerequisites

| Check | Result | Notes |
| :--- | :--- | :--- |
| P24 merged to `main` | **PASS** | PR #30 |
| P24 release blockers 1–3 addressed in repo | **PASS with notes** | Workflow + metadata done; npm org / Trusted Publisher / env still manual |
| Moderate OTel advisory accepted | **PASS with notes** | Residual risk from P24; not high/critical |

## 2. npm names & ownership

| Check | Result | Notes |
| :--- | :--- | :--- |
| `create-next-foundation` available | **PASS** | registry HTTP 404 |
| `next-foundation-cli` available | **PASS** | registry HTTP 404 |
| `@next-foundation/generator-core` available | **PASS** | registry HTTP 404 |
| `@next-foundation` org exists | **BLOCKER** | Create org + claim scope before first scoped publish |
| Maintainer Trusted Publishers bound | **BLOCKER** | Bind `release.yml` + env `npm-publish` on each package |

## 3. Package metadata

| Check | Result | Notes |
| :--- | :--- | :--- |
| Three packages not `private` | **PASS** | `publishConfig.access=public`, `provenance=true` |
| `@next-foundation/config` + root private | **PASS** | Changesets `ignore` for config |
| `files` / `bin` / `exports` / `engines` / LICENSE / README | **PASS** | Re-validated by `pnpm validate:release` |
| Fixed Changesets group | **PASS** | access `public` |

## 4. Automation

| Check | Result | Notes |
| :--- | :--- | :--- |
| `.github/workflows/release.yml` | **PASS** | select-mode → version / pack → publish |
| OIDC `id-token: write` only on publish | **PASS** | |
| Environment `npm-publish` approval | **BLOCKER** | Create environment + required reviewers in GitHub |
| No `NPM_TOKEN` in workflow | **PASS** | |

## 5. Validation executed in P25

| Check | Result | Notes |
| :--- | :--- | :--- |
| `pnpm validate:release` | **PASS** | Pack outside monorepo, hygiene, dry-run, changeset status (2026-12-05) |
| Full CI / P23 matrix | **N/A** | Reuse P23/P24 evidence; not re-run |

## Explicit blockers before public `v1.0.0` cut

1. Create npm org `@next-foundation` and confirm package name ownership.
2. Configure Trusted Publishers for all three packages (`release.yml`, env `npm-publish`).
3. Create GitHub Environment `npm-publish` with required reviewers; enable Actions PR creation.
4. Maintainer approval to merge Version Packages and approve the publish deployment.
