# Code Generators (P22)

Schematic implementations live in `@next-foundation/generator-core` (`src/codegen/`) and are invoked by:

```bash
npx next-foundation-cli generate <schematic> <name>
npx next-foundation-cli g <schematic> <name>
```

| Schematic | Output | Module gates |
| :--- | :--- | :--- |
| `feature` | `src/features/<kebab>/` (types, schema, panel, optional api/query/tests) | Adapts to `api`, `query`, `testing` |
| `component` | `src/components/shared/<kebab>.tsx` or `--feature` colocated | Optional `testing` stub; `--client` for Client Components |
| `hook` | `src/hooks/use-<name>.ts` or `--feature` colocated | Optional `testing` stub |
| `service` | `src/services/<kebab>.service.ts` | Uses `api` when installed; otherwise a stub |
| `store` | `src/stores/<kebab>.store.ts` or `--feature` colocated | Requires `zustand` |
| `schema` | `src/schemas/<kebab>.schema.ts` or `--feature` colocated | Zod (base) |
| `query` | `src/features/<feature>/api/<name>.{keys,queries}.ts` | Requires `query` and `--feature` |
| `page` | `src/app/.../page.tsx` (under `[locale]` when `i18n` is installed) | Adapts to `i18n`; optional `--feature` / `--path` |

Safety: naming validation, path sandboxing, never overwrite existing files, `--dry-run` is read-only.
