# P24 — Release-Readiness Checklist

Audit date: 2026-12-05 · Branch: `docs/p24-production-audit` · P23 evidence: merged PR #29 (`test/p23-cli-integration`).

Legend: **PASS** · **PASS with notes** · **BLOCKER** (must clear before/during P25 publish) · **N/A → P25**

---

## 1. Documentation & CLI contract

| Check | Result | Notes |
| :--- | :--- | :--- |
| README quick start / profiles / CLI examples | **PASS** | Rewritten; examples match live flags |
| CLI reference / module catalog / troubleshooting / deployment | **PASS** | Guides added or reused; deployment guide pre-existed |
| CONTRIBUTING / SECURITY / CHANGELOG / open-source | **PASS** | Added |
| Docs ↔ CLI 1:1 | **PASS** | Subcommand `--help` bug fixed and fixture-covered |
| Stale “planned / stub CLI” claims removed | **PASS** | README + overview status updated |

## 2. License

| Check | Result | Notes |
| :--- | :--- | :--- |
| Root `LICENSE` + SPDX on packages | **PASS** | MIT ([ADR-0027](../adr/0027-mit-license-selection.md)) |
| Third-party compatibility | **PASS with notes** | Permissive inventory; no copyleft hits |

## 3. Security & secrets

| Check | Result | Notes |
| :--- | :--- | :--- |
| High/critical `pnpm audit` | **PASS** | `pnpm audit --audit-level=high` clean |
| Moderate/low advisories | **PASS with notes** | Moderate `@opentelemetry/core` via `@vercel/otel`/`sdk-logs@0.208`; low `minimatch` via typescript-eslint. Track; not high/critical |
| Committed secrets / `.env` | **PASS** | No live secrets; gitleaks allowlist limited to synthetic fixtures |
| Architecture boundaries | **PASS** | Existing ESLint + fixture suite (P3–P16); not re-run full matrix in P24 |

## 4. Packaging & metadata

| Check | Result | Notes |
| :--- | :--- | :--- |
| `files` allowlists / `npm pack --dry-run` | **PASS** | CLIs: `dist` only; generator: `dist` + `assets` (incl. `_gitignore`); no package `src/` leak |
| `bin` shebang | **PASS** | `#!/usr/bin/env node` on both CLIs |
| `engines` / `exports` | **PASS** | Node `>=24.11.0`; export maps present |
| `license` / `repository` / `bugs` / `homepage` | **PASS** | Added in P24 |
| `private: true` / `0.0.0` | **Cleared in P25** | Three packages publishable; versions still `0.0.0` until Version Packages |
| `publishConfig` / Changesets `access: public` | **Cleared in P25** | See [p25-release-pipeline.md](./p25-release-pipeline.md) |
| npm scope & name ownership | **BLOCKER → P25 manual** | Names available; org/Trusted Publisher still required |
| Release workflow + provenance | **Cleared in P25 (config)** | `.github/workflows/release.yml` present; env approval still manual |

## 5. Production readiness & coupling

| Check | Result | Notes |
| :--- | :--- | :--- |
| Zero runtime `@next-foundation/*` in generated apps | **PASS** | Asserted in create/generator fixtures; dry-run deps are ordinary app packages |
| Storybook / OpenAPI | **PASS with notes** | Documented unsupported stubs |
| Bun CI / Yarn PnP | **PASS with notes** | Explicitly unsupported / unverified beyond adapter |
| Accessibility | **PASS with notes** | Design-system WCAG AA token work (P4); no new a11y regression sweep in P24 |
| P23 compatibility evidence | **PASS** | Reused; P24 ran targeted CLI help/pack/audit checks only |

---

## Explicit release blockers (before public `v1.0.0`)

1. **npm ownership** of `@next-foundation` and unscoped CLI names (or ADR’d scoped fallbacks).
2. **Remove `private`**, set versions via Changesets, set `publishConfig` / `access: "public"` for the three publishable packages.
3. **Automated release workflow** with provenance and a dry-run `pnpm -r publish`.
4. Maintainer confirmation that moderate OTel advisory is accepted or bumped for the `monitoring` module before calling the release “clean.”

Items 1–3 are **P25 scope**. Item 4 is a residual risk, not a P24 high/critical audit failure.

---

## Fixes applied in P24

- MIT `LICENSE` + package `license`/`repository` metadata; ADR-0027
- User docs (README, CLI reference, module catalog, troubleshooting, CONTRIBUTING, SECURITY, CHANGELOG, open-source guide)
- Subcommand `--help` capture for `next-foundation-cli` (and create CLI help buffer consistency)
- Roadmap / phase-status completion notes
