# Architecture Decision Records (ADRs)

This directory contains Architecture Decision Records capturing significant structural, technical, and workflow choices for **Next Foundation**.

## Status Definitions

To distinguish settled architectural principles from implementation proposals awaiting empirical validation, Next Foundation uses explicit ADR statuses:

- **Accepted** — The architectural pattern, boundary, or workflow is decided and governs all phases unless superseded by a newer ADR.
- **Accepted (Pending Verification in `<Phase>`)** — The architectural direction is chosen, while concrete version compatibility, packaging mechanics, or schema ergonomics must be empirically verified during the designated implementation phase before being treated as finalized fact.
- **Proposed** — Under active evaluation; not yet binding.
- **Superseded by ADR-XXXX** — Replaced by a subsequent decision record.

---

## ADR Index

| ID | Title | Status |
| :--- | :--- | :--- |
| [ADR-0001](./0001-monorepo-and-pnpm-workspaces.md) | Monorepo and pnpm Workspaces | Accepted (Verified in P1) |
| [ADR-0002](./0002-single-base-template-and-composable-modules.md) | Single Base Template and Composable Modules | Accepted (Verified in P16; composition merger in P18) |
| [ADR-0003](./0003-feature-based-application-architecture.md) | Feature-Based Application Architecture | Accepted |
| [ADR-0004](./0004-server-first-nextjs-architecture.md) | Server-First Next.js Architecture | Accepted (Next.js 16 Compatibility Verified in P2) |
| [ADR-0005](./0005-native-fetch-networking.md) | Native Fetch-Based Networking | Accepted |
| [ADR-0006](./0006-server-and-client-state-separation.md) | Server State and Client State Separation | Accepted |
| [ADR-0007](./0007-backend-independent-authentication.md) | Backend-Independent Authentication | Accepted (Verified in P8; see ADR-0018) |
| [ADR-0008](./0008-cli-and-generator-separation.md) | CLI and Generator Separation | Accepted |
| [ADR-0009](./0009-template-versioning-and-distribution.md) | Template Versioning and Distribution | Accepted (Bundling Mechanics Validated in P20) |
| [ADR-0010](./0010-github-flow-and-release-strategy.md) | GitHub Flow and Release Strategy | Accepted (npm Scope Ownership Pending Verification Before P25) |
| [ADR-0011](./0011-workspace-toolchain-baseline.md) | Workspace Toolchain Baseline (Node.js, pnpm, TypeScript, tsup) | Accepted |
| [ADR-0012](./0012-generated-playground-from-base-template.md) | Generated Playground Derived from the Canonical Base Template | Accepted (Verified in P2) |
| [ADR-0013](./0013-code-quality-toolchain-and-typescript-6-pin.md) | Code Quality Toolchain and TypeScript 6.0 Pin | Accepted (Verified in P3) |
| [ADR-0014](./0014-design-tokens-shadcn-and-theming.md) | Design Tokens, shadcn/ui Primitives, and Theming | Accepted (Verified in P4) |
| [ADR-0015](./0015-layout-shells-and-shared-components.md) | Layout Shells, Navigation Contract, and Shared Components | Accepted (Verified in P5) |
| [ADR-0016](./0016-native-fetch-http-client.md) | Native Fetch HTTP Client, Error Model, and Retry Policy | Accepted (Verified in P6) |
| [ADR-0017](./0017-tanstack-query-and-zustand-state-architecture.md) | TanStack Query and Zustand State Architecture | Accepted (Verified in P7) |
| [ADR-0018](./0018-authentication-session-and-rbac-architecture.md) | Authentication, Server-Mediated Sessions, and RBAC Architecture | Accepted (Verified in P8) |
| [ADR-0019](./0019-forms-and-data-table-architecture.md) | Forms and Data Table Architecture | Accepted (Verified in P9) |
| [ADR-0020](./0020-internationalization-and-seo-architecture.md) | Internationalization and SEO Architecture | Accepted (Verified in P10) |
| [ADR-0021](./0021-security-headers-csp-and-error-handling.md) | Security Headers, Content Security Policy, and Error Handling | Accepted (Verified in P11) |
| [ADR-0022](./0022-rendering-caching-and-performance-budgets.md) | Rendering, Caching, and Performance Budgets | Accepted (Verified in P12) |
| [ADR-0023](./0023-application-testing-harness.md) | Application Testing Harness (Vitest, RTL, MSW, Playwright) | Accepted (Verified in P13) |
| [ADR-0024](./0024-observability-and-monitoring.md) | Observability, Structured Logging, and Optional Exporters | Accepted (Verified in P14) |
| [ADR-0025](./0025-devops-containerization-and-ci-templates.md) | Containerization, Health Probes, and CI Templates | Accepted (Verified in P15) |
| [ADR-0026](./0026-p16-composed-playground.md) | Composed Playground and Full Integration Overlay | Accepted in P16 |
| [ADR-0027](./0027-mit-license-selection.md) | MIT License Selection | Accepted (Verified in P24) |
| [ADR-0028](./0028-npm-trusted-publishing.md) | npm Trusted Publishing and Release Approval | Accepted (Configured in P25; first publish pending maintainer setup) |

---

## Authoring Rules

1. Number new ADRs sequentially (`0018-<kebab-title>.md`) and add them to the index table above.
2. Include all required sections: **Status**, **Context**, **Decision**, **Alternatives Considered**, **Consequences**, and **Trade-offs**.
3. Never silently rewrite historical decisions—when an architecture evolves, mark the old ADR `Superseded` and record the new context in a fresh ADR.
