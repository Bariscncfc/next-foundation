# Full integration overlay (retired in P18)

The hand-maintained `templates/integrations/full` overlay is **retired**.

Canonical composition now lives in `@next-foundation/generator-core` (`composeProject`):

- Base template + selected module files
- Deterministic `package.json`, env schemas, `.env.example`, `next.config.ts`, `src/proxy.ts`, and `src/providers/app-providers.tsx`
- `next-foundation.json` emission and collision / dependency validation

Repository tooling uses `scripts/compose-template.mjs` (`--bare`, `--minimal`, `--profile <id>`, `--modules a,b`, or full selectable modules). See [ADR-0026](../../../docs/adr/0026-p16-composed-playground.md) and [module-system.md](../../../docs/architecture/module-system.md).
