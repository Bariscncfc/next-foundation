# AGENTS.md — Canonical AI Agent Instructions

Single source of operating instructions for AI agents in `next-foundation`. Tool entrypoints (`CLAUDE.md`, `.cursor/rules/*`) must point here—do not fork or restate these rules elsewhere.

---

## 1. Project Summary

Modular Next.js ecosystem: App Router base template (`templates/base`), composable modules, profiles, schematics, `packages/generator-core`, and CLIs (`create-next-foundation`, `next-foundation-cli`).

**Core invariant:** Generated apps remain standard, independently maintainable Next.js applications with **zero runtime dependency** on Next Foundation CLIs or generators. Never wrap App Router primitives in a custom meta-framework.

---

## 2. Mandatory Operating Rules

1. **Phase first.** Before edits, read `docs/roadmap/phase-status.md` and the target phase in `docs/roadmap/master-roadmap.md`. Implement **only** that phase; stop when complete.
2. **Selective context.** Load **only** §3 docs (and matching source) for the active task. Avoid repo-wide dumps.
3. **Git state.** Check `git status` and branch vs the phase expected branch ([git workflow](docs/guides/git-workflow.md)). Stop if the branch is wrong or unrelated dirty changes would be overwritten.
4. **Minimal diffs.** No unrelated refactors; preserve user edits outside task scope.
5. **Dependencies.** Add packages only when the active phase documents the requirement.
6. **Git & release safety.** Never commit to `main`. Never `git commit`, `git push`, `npm publish`, or merge without explicit user approval in the current turn.
7. **Verification integrity.** Never bypass failing checks (`--no-verify`, `as any`, `@ts-ignore`), swallow errors, or claim unexecuted checks passed—report what ran and what did not.
8. **Secrets.** Never hardcode, log, or expose credentials, tokens, or private keys.
9. **ADRs.** Record significant architectural or compatibility decisions in `docs/adr/`.
10. **Blockers.** Surface unresolved architecture, peer-dependency, or repo-condition issues early; do not guess silently.

Architecture, security, and quality details are **not** duplicated here—follow the guides in §3 and any scoped `.cursor/rules/*.mdc` that match the files you edit.

---

## 3. Selective Documentation Loading Index

| When working on… | Read only… |
| :--- | :--- |
| Phase scope & status | `docs/roadmap/phase-status.md`, `docs/roadmap/master-roadmap.md` |
| Principles & stack | `docs/architecture/overview.md` |
| Monorepo packages (`P1`+) | `docs/architecture/repository-structure.md` |
| App `src/`, RSC, features (`P2`–`P15`) | `docs/architecture/application-architecture.md`, `docs/guides/engineering-standards.md` |
| Tokens / UI / theme (`P4`+) | `docs/guides/design-system.md` |
| Layouts / nav / shared UI (`P5`+) | `docs/guides/layouts.md` |
| HTTP client / API errors (`P6`+) | `docs/guides/api-networking.md` |
| Query / Zustand / URL state (`P7`+) | `docs/guides/state-management.md` |
| Auth / RBAC (`P8`+); headers / CSP / env (`P11`) | `docs/guides/authentication.md`, `docs/guides/security-standards.md` |
| Cache / budgets / vitals (`P12`+) | `docs/guides/performance-caching.md` |
| Logging / OTel / Sentry / RUM (`P14`+) | `docs/guides/observability.md` |
| Docker / CI templates / deploy (`P15`+) | `docs/guides/deployment.md` |
| Forms / uploads / tables (`P9`+) | `docs/guides/forms-data-management.md` |
| Locales / messages (`P10`+) | `docs/guides/i18n.md` |
| Metadata / SEO (`P10`+) | `docs/guides/seo.md` |
| Unit / MSW / Playwright (`P3`+) | `docs/guides/testing-strategy.md` |
| Modules / profiles (`P16`–`P18`) | `docs/architecture/module-system.md`, `docs/architecture/project-profiles.md` |
| CLI / generators (`P19`–`P23`) | `docs/architecture/cli-architecture.md`, `docs/guides/cli-reference.md`, `docs/guides/cli-compatibility.md` (P23) |
| Modules / profiles user catalog | `docs/guides/module-catalog.md` (with architecture docs above) |
| Docs / license / release audit (`P24`) | `docs/audits/p24-release-readiness.md`, `docs/guides/open-source.md`, `docs/guides/troubleshooting.md`, `CONTRIBUTING.md`, `SECURITY.md` |
| Branches / PRs / Changesets (`P25`) | `docs/guides/git-workflow.md`, `docs/guides/release-strategy.md` |
| Historical decisions | `docs/adr/README.md` → relevant ADR only |
