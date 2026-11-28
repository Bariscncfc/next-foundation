# ADR-0003: Feature-Based Application Architecture

## Status

Accepted

## Context

Traditional frontend boilerplates organize source code solely by technical type (`components/`, `hooks/`, `api/`, `types/`, `schemas/`). In small prototypes this feels tidy, but as enterprise and SaaS applications grow past a handful of screens, engineers must jump across six top-level directories to modify a single domain capability, internal helpers leak across unrelated domains, and circular imports proliferate.

Conversely, placing all domain logic directly inside Next.js `src/app/` route folders couples business logic tightly to URL topology and risks accidentally exposing helper files or confusing route colocation conventions.

## Decision

Adopt a **hybrid feature-based architecture** inside `src/`:

- **`src/app/`** serves strictly as a thin routing, layout, metadata, and page-composition shell.
- **`src/features/<domain>/`** encapsulates vertical business domains (`api/`, `components/`, `hooks/`, `schemas/`, `types/`, `utils/`), exposing a controlled public surface via `src/features/<domain>/index.ts` (and `server.ts` where server-only isolation is needed).
- **Shared layers** (`src/components/ui/`, `src/components/shared/`, `src/lib/`, `src/services/`, `src/hooks/`, `src/utils/`, `src/types/`) hold strictly domain-agnostic primitives and cross-cutting infrastructure.
- Direct imports from one feature into another (`features/orders` → `features/users`) are forbidden; cross-feature coordination occurs via `src/app/` composition, URL state, or justified shared core contracts.
- Internal subdirectory barrel files (`index.ts`) are avoided to preserve bundler tree-shaking and RSC/client graph clarity.

## Alternatives Considered

1. **Flat Technical-Layer Architecture (`src/components`, `src/hooks`, `src/services` only):** Rejected for medium/large apps due to poor domain cohesion and unrestricted cross-domain coupling.
2. **Strict Feature-Sliced Design (FSD 7-layer taxonomy: `app/pages/widgets/features/entities/shared`):** FSD's strict distinction between `entities`, `features`, and `widgets` introduces steep cognitive overhead and ceremonial boilerplate that conflicts with our "prefer simplicity over unnecessary abstraction" principle.
3. **Pure `src/app/` Colocation (`_components`, `_actions` inside every route):** Works for single-route UI, breaks down when domain logic is shared across multiple routes (e.g., `/dashboard/users`, `/settings/team`, and modal workflows).

## Consequences

- High domain cohesion: deleting, refactoring, or onboarding onto a feature is localized to `src/features/<domain>/`.
- Architectural boundaries can be mechanically enforced by ESLint import rules (P3) and verified by `next-foundation-cli doctor` (P22).

## Trade-offs

- Engineers must exercise judgment on when an entity belongs inside a feature vs `src/services/` or `src/components/shared/` (guided by the Rule of Three documented in `application-architecture.md`).
