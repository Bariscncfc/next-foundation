# Release Strategy

> **Status:** P25 configures Changesets automation, npm Trusted Publishing (OIDC), provenance, and the maintainer release runbook. Packages stay at `0.0.0` until the **Version Packages** PR is merged. Do not publish without explicit approval.

---

## 1. Semantic Versioning Policy

All publishable packages in Next Foundation follow [Semantic Versioning 2.0.0](https://semver.org/) (`MAJOR.MINOR.PATCH`):

- **Pre-1.0 Development (`0.y.z`):**
  - Minor bumps (`0.1.0` → `0.2.0`) correspond to major roadmap milestones and may include documented contract refinements while the architecture stabilizes.
  - Patch bumps (`0.4.0` → `0.4.1`) deliver backwards-compatible bug fixes, template refinements, and security patches.
- **Stable Public Releases (`1.0.0+`):**
  - **MAJOR (`X.0.0`):** Breaking CLI flag changes, incompatible `next-foundation.json` or module manifest schema changes, or major Next.js baseline upgrades (e.g., Next.js 16 → 17).
  - **MINOR (`1.Y.0`):** New composable modules, new project profiles, new `generate` schematics, or additive backwards-compatible CLI options.
  - **PATCH (`1.0.Z`):** Bug fixes in generated code, CLI edge-case fixes, documentation improvements, and non-breaking dependency patches.

### Synchronized Milestone Versioning

Public CLI and core generator packages (`create-next-foundation`, `next-foundation-cli`, `@next-foundation/generator-core`) use **fixed/linked versioning** via Changesets so that CLI version `X.Y.Z` always corresponds unambiguously to template/module catalog version `X.Y.Z` ([ADR-0009](../adr/0009-template-versioning-and-distribution.md), [ADR-0028](../adr/0028-npm-trusted-publishing.md)).

---

## 2. Planned Release Milestones

| Target Version | Milestone Name | Roadmap Phases | Key Capabilities Unlocked |
| :--- | :--- | :--- | :--- |
| **`v0.1.0`** | Engineering Foundation | P0 – P3 | Monorepo workspace, Next.js 16 base template, strict TypeScript/ESLint/Prettier/CI foundation *(internal repo tag)* |
| **`v0.2.0`** | Application Infrastructure | P4 – P9 | Design system, layouts, native `fetch` API layer, state management, auth/RBAC contract, forms & data tables *(internal repo tag)* |
| **`v0.3.0`** | Production Engineering | P10 – P15 | `next-intl` & SEO, security headers & error boundaries, caching/perf, Vitest/Playwright/MSW, OTel monitoring, Docker & CI *(internal repo tag)* |
| **`v0.4.0`** | Modular Template System | P16 – P18 | Extracted declarative `modules/*`, four `profiles/*`, composition & compatibility matrix validation *(alpha preview)* |
| **`v0.5.0`** | CLI Engineering | P19 – P22 | `create-next-foundation`, `next-foundation-cli` (`add`, `generate`, `doctor`), bundled template assets *(beta preview)* |
| **`v1.0.0`** | First Stable Public Release | P23 – P25 | Cross-OS & multi-package-manager integration matrix, production security/docs audit, automated npm publishing |

---

## 3. Changesets & Changelog Workflow

1. **Authoring Changes:** Any PR touching publishable packages, `templates/base`, `modules/`, `profiles/`, or `generators/` includes a `.changeset/*.md` file (`pnpm changeset`) describing user-facing impact and semver bump level (`patch`, `minor`, `major`). Documentation-only or internal test PRs may use `pnpm changeset --empty`.
2. **Automated Version PR:** Pushing changesets to `main` triggers `.github/workflows/release.yml`. In **version** mode, Changesets opens or updates a **"Version Packages"** PR that bumps versions, rewrites fixed-group deps, and writes package changelogs.
3. **Publishing & Git Tagging:** Merging the **"Version Packages"** PR into `main` selects **publish** mode: pack with `pnpm pack` (rewrites `workspace:*`), then publish via npm Trusted Publishing with automatic provenance, create Git tags, and open GitHub Releases.
4. **Explicit approval:** The publish job uses the GitHub Environment `npm-publish` with required reviewers. Merge of the Version Packages PR is the content gate; environment approval is the registry-write gate.

Local helpers:

```bash
pnpm changeset status
pnpm validate:release          # pack + dry-run + outside-monorepo install (no publish)
# After a real publish only:
pnpm smoke:published           # or: pnpm smoke:published -- 1.0.0
```

---

## 4. Publishable Packages

| Workspace Path | npm Name | Visibility |
| :--- | :--- | :--- |
| `packages/create-next-foundation` | `create-next-foundation` | Public (`publishConfig.access: public`) |
| `packages/next-foundation-cli` | `next-foundation-cli` | Public |
| `packages/generator-core` | `@next-foundation/generator-core` | Public |
| `packages/shared-config` | `@next-foundation/config` | **Private** (Changesets `ignore`; not published) |
| repo root | `next-foundation` | **Private** |

Registry probe (2026-12-05): all three public names returned HTTP 404 (available). The `@next-foundation` npm org does **not** exist yet and must be created before the first scoped publish.

---

## 5. Maintainer configuration (manual — required before first publish)

### npm account & scope

1. Sign in at [npmjs.com](https://www.npmjs.com/) with the maintainer account (enable 2FA).
2. Create the **`next-foundation`** organization (scope `@next-foundation`). Transfer ownership only to trusted maintainers.
3. Do **not** publish locally for routine releases. Prefer CI Trusted Publishing.
4. Optional emergency path only: granular automation token with **bypass 2FA** disabled where possible; store as a short-lived secret and rotate immediately. Trusted Publishing is the default.

### npm Trusted Publishers (per package)

For each of `create-next-foundation`, `next-foundation-cli`, and `@next-foundation/generator-core`:

1. On npm → package (or “Add package” for first publish) → **Trusted Publisher**.
2. Provider: **GitHub Actions**.
3. Repository: `Bariscncfc/next-foundation`.
4. Workflow filename: **`release.yml`** (must match exactly).
5. Environment name: **`npm-publish`** (must match the job `environment`).
6. Allowed action: **`npm publish`** (and staged publish if/when Changesets supports it).

First publish of brand-new names can use Trusted Publishing after the publisher binding exists; if npm requires a one-time token for package creation, use a short-lived granular token once, then rely solely on OIDC.

### GitHub repository settings

1. **Settings → Actions → General:** enable **Allow GitHub Actions to create and approve pull requests**.
2. **Settings → Environments → New environment:** name `npm-publish`.
   - Add **Required reviewers** (maintainer(s)).
   - Optionally restrict to `main`.
3. Do **not** add long-lived `NPM_TOKEN` for this workflow.
4. Keep the repository **public** for provenance attestations (private repos cannot attach npm provenance).
5. Branch protection on `main` should still require CI (`Quality gates`, etc.). The Release workflow is additive.

---

## 6. Cutting `v1.0.0` (runbook)

1. Confirm P25 branch is merged and `main` is green (CI + CLI compatibility evidence from P23 reused).
2. Confirm npm org + Trusted Publishers + `npm-publish` environment are configured (§5).
3. Ensure `.changeset/p25-v1-initial-release.md` (or successor) is on `main`.
4. Release workflow opens **Version Packages** → review diffs (`0.0.0` → `1.0.0`, changelogs, lockfile if any).
5. Squash-merge the Version Packages PR with a Conventional Commit title.
6. Approve the pending **`npm-publish`** environment deployment when the publish job waits.
7. Verify npm package pages show versions + Provenance; run `pnpm smoke:published -- 1.0.0`.
8. Attach or edit the GitHub Release notes using [docs/releases/v1.0.0-draft.md](../releases/v1.0.0-draft.md).

---

## 7. Post-publish smoke tests

| Check | Command / action |
| :--- | :--- |
| CLI help via registry | `pnpm smoke:published -- <version>` |
| Scaffold dry-run | included in smoke script (`--dry-run --skip-install`) |
| Provenance UI | npm package → **Provenance** tab |
| Optional deeper | `pnpm validate:cli-integration --suite smoke` still validates packed local tarballs; use registry install in a clean temp dir for live confirmation |

---

## 8. Release failure recovery

| Failure | Recovery |
| :--- | :--- |
| Version PR incorrect | Close or fix forward with a new changeset; do not force-push `main`. |
| Publish job rejected / OIDC misconfigured | Fix Trusted Publisher workflow/environment names; re-run the failed `publish` job after approval. No version bump needed if nothing was published. |
| Partial publish (one package ok, another failed) | Inspect npm for which versions exist. Re-run publish for remaining packages only after fixing the error. Avoid republishing an existing version — bump a patch via a new changeset if a bad tarball landed. |
| Bad `latest` tarball already published | Publish a **patch** fix ASAP; do not delete versions users may have installed unless npm security process requires it. Document the bad range in `CHANGELOG` / GitHub Release. |
| Secrets leaked | Rotate immediately; revoke tokens; follow [SECURITY.md](../../SECURITY.md). Trusted Publishing avoids long-lived write tokens by design. |
| Accidental local publish | Treat as incident: verify tarball contents, yank only if policy allows, otherwise patch-forward. |

Never use `--no-verify`, never commit `.npmrc` auth tokens, and never publish `@next-foundation/config` or the root workspace package.

---

## 9. Packaging hygiene checklist

1. **Scope & names:** claim `@next-foundation` org; keep unscoped CLI names unless npm similarity forces an ADR’d rename.
2. **Trusted Publishing / provenance:** OIDC on `release.yml` + `npm-publish` environment; `publishConfig.provenance: true`.
3. **Tarball hygiene:** `pnpm validate:release` (and P23/P24 pack evidence). CLIs ship `dist` + `LICENSE` + `README`; generator ships `dist` + `assets` + license/readme. No `src/`, no `.env`, no `workspace:*` in packed `package.json`.
4. **Private internals:** `@next-foundation/config` and root remain `private: true` and are Changesets-ignored / unpublished.
