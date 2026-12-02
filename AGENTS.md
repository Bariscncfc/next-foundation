# AGENTS.md — Canonical AI Agent Instructions

This file is the **single canonical source of operating instructions** for all AI coding agents working in `next-foundation`. Tool-specific files (`CLAUDE.md`, `.cursor/rules/project.mdc`) point here to avoid instruction drift.

---

## 1. Project Summary

**Next Foundation** is a modular Next.js development ecosystem consisting of a canonical Next.js 16 App Router base template (`templates/base`), composable modules (`modules/`), configurable profiles (`profiles/`), code schematics (`generators/`), a shared generation engine (`packages/generator-core`), and two CLIs (`packages/create-next-foundation` and `packages/next-foundation-cli`).

**Core Invariant:** Generated applications must remain standard, independently maintainable Next.js applications with **zero runtime dependency** on Next Foundation CLI or generator packages. Never build custom meta-framework wrappers over native Next.js primitives.

---

## 2. Mandatory Operating Rules

1. **Read current phase requirements first.** Before writing or editing any file, inspect `docs/roadmap/phase-status.md` and the target phase entry in `docs/roadmap/master-roadmap.md`.
2. **Optimize context usage.** Read **only** the documentation and source files relevant to the active task. Avoid blind repository-wide file dumps.
3. **Verify Git state before making edits.** Check `git status` and the current branch against the phase's expected branch (`docs/guides/git-workflow.md`). Stop and report if you are on the wrong branch or if unrelated dirty changes would be overwritten.
4. **Strict phase discipline — do not implement future phases.** Deliver only the scope of the active phase and **stop immediately** after completing it.
5. **No unrelated refactoring.** Keep changes small, focused, and reviewable.
6. **Preserve user changes.** Never revert, overwrite, or modify user edits outside the active task scope.
7. **Dependency discipline.** Do not install or add dependencies without a documented architectural requirement in the active phase.
8. **Git & release safety:**
   - **Never** commit directly to `main`.
   - **Never** `git commit`, `git push`, `npm publish`, or merge PRs without explicit user approval in the current turn.
9. **Verification integrity:**
   - **Never** bypass failing tests, lint rules, or type checks (`--no-verify`, `as any`, `@ts-ignore`).
   - **Never** hide or swallow errors.
   - **Never** claim that unexecuted checks passed—explicitly report what ran and what was not applicable.
10. **Secret protection.** Never hardcode, log, or expose real credentials, tokens, or private keys.
11. **Document architectural changes.** Record significant architectural decisions or empirical compatibility adjustments in `docs/adr/`.
12. **Surface blockers early.** Clearly report unresolved architectural questions, peer-dependency incompatibilities, or unexpected repository conditions rather than guessing silently.

---

## 3. Selective Documentation Loading Index

Load **only** the reference document(s) needed for your current task:

| When Working On... | Read Only... |
| :--- | :--- |
| Current phase scope & status | `docs/roadmap/phase-status.md`, `docs/roadmap/master-roadmap.md` |
| System principles & tech stack | `docs/architecture/overview.md` |
| Monorepo packages & directories (`P1`+) | `docs/architecture/repository-structure.md` |
| Next.js `src/` code, RSC/client boundaries, features (`P2`–`P15`) | `docs/architecture/application-architecture.md`, `docs/guides/engineering-standards.md` |
| Tokens, UI primitives, theming (`P4`+) | `docs/guides/design-system.md` |
| Layout shells, navigation, shared components (`P5`+) | `docs/guides/layouts.md` |
| HTTP client, API errors, networking (`P6`+) | `docs/guides/api-networking.md` |
| TanStack Query, Zustand, URL state (`P7`+) | `docs/guides/state-management.md` |
| Auth, sessions, RBAC, headers, CSP, env vars (`P8`+, `P11`) | `docs/guides/authentication.md`, `docs/guides/security-standards.md` |
| Forms, field errors, uploads, data tables (`P9`+) | `docs/guides/forms-data-management.md` |
| Locales, messages, localized routing and validation (`P10`+) | `docs/guides/i18n.md` |
| Metadata, canonical/hreflang, sitemap, robots, indexing, JSON-LD (`P10`+) | `docs/guides/seo.md` |
| Unit, component, MSW, Playwright, or matrix tests (`P3`+) | `docs/guides/testing-strategy.md` |
| Module manifests, profiles, composition (`P16`–`P18`) | `docs/architecture/module-system.md`, `docs/architecture/project-profiles.md` |
| CLI flags, prompts, exit codes, generators (`P19`–`P23`) | `docs/architecture/cli-architecture.md` |
| Branches, commits, PRs, Changesets (`All phases`, `P25`) | `docs/guides/git-workflow.md`, `docs/guides/release-strategy.md` |
| Historical context & trade-offs | `docs/adr/README.md` (then only the relevant ADR) |
