# ADR-0007: Backend-Independent Authentication

## Status

Accepted (Verified in P8; see [ADR-0018](./0018-authentication-session-and-rbac-architecture.md))

## Context

Authentication is the single highest source of vendor lock-in and rewrite churn in Next.js starter templates. Templates that hardwire Auth.js + Prisma, Clerk, Supabase Auth, or Firebase force every team using an existing corporate OIDC provider, Go/Java/.NET BFF API, AWS Cognito, or Better Auth to rip out dozens of tightly coupled files before writing their first feature.

At the same time, omitting authentication patterns altogether leaves teams without clear conventions for `HttpOnly` session cookies, server-side Data Access Layer guards, RBAC checks, and protected layouts.

## Decision

Design `modules/auth` and `modules/rbac` around a **backend-independent authentication adapter contract** rather than bundling a specific identity provider or database ORM:

- Define a minimal, typed server-first `AuthAdapter` interface (`getSession`, `requireSession`, `signIn`, `signOut`) returning normalized `Session` and `AuthUser` domain types.
- Provide a clean reference cookie/session implementation backed by standard `HttpOnly`, `Secure`, `SameSite` cookies and your API (`modules/api`), designed so swapping in OIDC/OAuth2, Auth.js, Better Auth, or an enterprise BFF requires editing **only** the adapter implementation in `src/lib/auth/`—zero changes in `src/features/*` or `modules/rbac`.
- Enforce authorization checks on the server (Server Components, Server Actions, Route Handlers) rather than relying solely on Edge middleware or client UI hiding.
- Concrete adapter ergonomics alongside Next.js 16 async `cookies()`/`headers()` APIs will be validated in **Phase P8**.

## Alternatives Considered

1. **Hardcode Auth.js (NextAuth v5) or Better Auth + Database Adapter:** Great for standalone full-stack monoliths, counterproductive when Next.js acts as the frontend to an existing enterprise backend.
2. **Managed SaaS Auth Provider (Clerk / Auth0 SDK):** Violates our "avoid vendor lock-in" principle and introduces recurring third-party per-MAU cost assumptions.
3. **JWTs Stored in `localStorage`:** Rejected outright as an insecure default vulnerable to XSS token theft.

## Consequences

- Generated applications stay decoupled from identity vendors and database ORMs while still getting turnkey protected route patterns, session typing, CSRF awareness, and RBAC primitives.
- Future community or optional provider recipes (e.g., an OIDC or Better Auth adapter guide) can plug directly into the `AuthAdapter` interface.

## Trade-offs

- Teams building a self-contained database-backed app without an external backend must connect their chosen auth provider to the `AuthAdapter` contract rather than getting a pre-configured SQL user table out of the box.
