# Release Strategy

> **Status:** Versioning and Changesets policy are in force. Public npm publishing and release automation remain **P25**. P24 completed the docs/license/tarball audit ([checklist](../audits/p24-release-readiness.md)).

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

Public CLI and core generator packages (`create-next-foundation`, `next-foundation-cli`, `@next-foundation/generator-core`) use **fixed/linked versioning** via Changesets so that CLI version `X.Y.Z` always corresponds unambiguously to template/module catalog version `X.Y.Z` ([ADR-0009](../adr/0009-template-versioning-and-distribution.md)).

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

Changesets was initialized in P1 (`.changeset/config.json`) and release automation is added in P25. Releases are managed with **[Changesets](https://github.com/changesets/changesets)**:

1. **Authoring Changes:** Any PR touching publishable packages, `templates/base`, `modules/`, `profiles/`, or `generators/` includes a `.changeset/*.md` file (`pnpm changeset`) describing user-facing impact and semver bump level (`patch`, `minor`, `major`). Documentation-only or internal test PRs may use `pnpm changeset --empty`.
2. **Automated Version PR:** Merging changesets to `main` triggers the GitHub Actions Release workflow (`changesets/action`), opening or updating a persistent **"Version Packages"** PR that bumps `package.json` versions, synchronizes bundled template version constants, and generates structured `CHANGELOG.md` entries.
3. **Publishing & Git Tagging:** Merging the **"Version Packages"** PR into `main` runs the full CI verification suite (build + integration matrix), publishes updated packages to the npm registry, creates annotated Git tags, and publishes GitHub Releases.

> **P1 initial configuration (safety defaults):** all four workspace packages are `"private": true` with version `0.0.0`, so `changeset publish` cannot publish any of them; `"access": "restricted"` is the config default; `fixed` groups `create-next-foundation`, `next-foundation-cli`, and `@next-foundation/generator-core` per the synchronized versioning policy above; `commit: false`; no npm credentials, release workflow, or tags exist. P25 removes `private` from the three public packages, sets `access: "public"`, and adds the release workflow after npm ownership is verified.

---

## 4. npm Publishing & Package Ownership Requirements

### Target Publishable Packages

| Workspace Path | Provisional npm Name | Visibility |
| :--- | :--- | :--- |
| `packages/create-next-foundation` | `create-next-foundation` | Public (`access: "public"`) |
| `packages/next-foundation-cli` | `next-foundation-cli` | Public (`access: "public"`) |
| `packages/generator-core` | `@next-foundation/generator-core` | Public (`access: "public"`) |
| `packages/shared-config` | `@next-foundation/config` | Internal workspace (`private: true` initially; public only if external consumption is desired) |

### Pre-Publish Verification Checklist (Required Before / During P25)

1. **Scope & Name Ownership:** **BLOCKER** — Verify and claim `@next-foundation` plus unscoped `create-next-foundation` / `next-foundation-cli` (npm similarity checks may force scoped fallbacks `@next-foundation/create` / `@next-foundation/cli` via ADR).
2. **Trusted Publishing / Provenance:** **BLOCKER** — Configure npm Trusted Publishers (OIDC) or automation tokens with `--provenance`.
3. **Tarball Hygiene (`npm pack --dry-run`):** **PASS in P24** — Explicit `files` allowlists; CLIs ship `dist` only; generator ships `dist` + `assets` (no package `src/`). Re-verify after any pack script change.
4. **License & metadata:** **PASS in P24** — MIT `LICENSE`, `license` / `repository` / `bugs` / `homepage` on packages. P25 still sets `publishConfig` and clears `private`.
5. Full checklist: [docs/audits/p24-release-readiness.md](../audits/p24-release-readiness.md).
