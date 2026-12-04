# ADR-0025: Containerization, Health Probes, and CI Templates

## Status

Accepted (Verified in P15)

## Context

P15 must deliver production containerization and CI templates for generated apps while:

1. Preserving the core invariant that apps are ordinary Next.js projects (no meta-framework runtime).
2. Keeping Docker and CI files **independently extractable** as the future `docker` module (P16).
3. Reusing existing quality gates, security scanning, and test commands instead of inventing parallel pipelines.
4. Never embedding secrets in images, build args, or repository configuration.
5. Avoiding Kubernetes/Terraform and deployment-provider lock-in.

## Decision

1. **`output: "standalone"`** in `templates/base/next.config.ts` so the multi-stage `Dockerfile` can copy a traced Node server without `node_modules` bloat. Vercel ignores this setting.
2. **App-root Docker assets** (`Dockerfile`, `.dockerignore`, `docker-compose.yml`) targeting a single application directory—not the monorepo—so P16 can move them into `modules/docker` without path surgery.
3. **`GET /api/health`** returns only `{ "status": "ok" }` with `Cache-Control: no-store`. The handler imports no env modules so probes stay healthy when secrets are injected only at runtime.
4. **Graceful shutdown**: `STOPSIGNAL SIGTERM`, Compose `stop_grace_period`, and a lightweight `registerGracefulShutdown()` logger in `instrumentation.ts`. Next.js owns HTTP drain; we do not replace `server.js`.
5. **Build-time vs runtime env**: only `NEXT_PUBLIC_*` (and documented CSP/indexing flags) may appear as Docker build args; private values are runtime `ENV` / Compose `env_file` / platform secrets. Builder sets `SKIP_ENV_VALIDATION=true` solely for the asset build.
6. **CI**: extend the monorepo GitHub Actions workflow with a container smoke job (`scripts/validate-docker.mjs`). Ship generated-app `.github/workflows/ci.yml`, `.gitlab-ci.yml`, and Dependabot configs that call the app’s own `package.json` scripts—no monorepo-only steps.
7. **Dependabot** at the monorepo root and in the template for npm + GitHub Actions on a weekly cadence.

## Alternatives Considered

- **Monorepo-context Dockerfile.** Rejected: couples the image to workspace layout and blocks clean `docker` module extraction.
- **Custom Node HTTP wrapper for shutdown.** Rejected: Next.js standalone already handles SIGTERM; a wrapper adds maintenance cost.
- **Rich health payloads (version, deps, uptime).** Rejected: information disclosure; load balancers only need a stable 200.
- **Separate “deploy” workflows per cloud.** Rejected as out of scope and provider-coupled.
- **Kaniko / BuildPacks only.** Rejected: Dockerfile remains the portable baseline teams already operate.

## Consequences

- Generated apps can `docker build` from their root after `create-next-foundation`.
- Container CI proves non-root execution and `/api/health` without a registry.
- P16 can lift Docker/CI files into `modules/docker` with minimal edits.
- Authors must rebuild when changing `NEXT_PUBLIC_*` values.

## Trade-offs

- Standalone output slightly changes local `.next` layout; `next start` remains supported.
- Alpine + Corepack pnpm installs need network during image build when no lockfile is present (template smoke builds).
- GitLab container job expects Docker-in-Docker; some GitLab runners need privileged mode or an alternate executor.
