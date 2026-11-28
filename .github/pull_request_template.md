## Phase & Scope

- **Roadmap Phase:** `P__ — <Phase Name>` *(or `Bugfix / Chore` if outside phase progression)*
- **Target Milestone:** `v0._._`

## Summary

<!-- Concise summary of what this PR delivers and why. -->

## Architectural Alignment

- [ ] Adheres to non-negotiable principles in `docs/architecture/overview.md`
- [ ] Preserves generated-application runtime independence from Next Foundation CLI packages
- [ ] Follows feature/layer import boundaries (`docs/architecture/application-architecture.md`)
- [ ] Strictly scoped to the current phase (no future-phase leakage or unrelated refactoring)
- [ ] New or updated architectural decisions recorded in `docs/adr/` *(or N/A)*

## Verification

<!-- Mark only checks that were actually executed. Mark N/A if tooling does not yet exist in the current phase. -->

- [ ] `git diff --check` (no whitespace/conflict marker issues)
- [ ] Type-check (`pnpm typecheck`) — *Executed / N/A*
- [ ] Lint & Format (`pnpm lint`) — *Executed / N/A*
- [ ] Automated Tests (`pnpm test`) — *Executed / N/A*
- [ ] Build Verification (`pnpm build`) — *Executed / N/A*

## Notes / Risks / Follow-ups

<!-- Highlight any empirical compatibility findings, assumptions, or deferred items for subsequent phases. -->
