# Deployment Guide (Docker & Vercel)

How to run a Next Foundation application in production with containers or Vercel. Generated apps stay ordinary Next.js projects: no runtime dependency on Next Foundation CLIs.

Docker/CI assets ship with the `docker` module (`next-foundation-cli add docker` or profiles that include it, e.g. `enterprise`). Related: [Security Standards](./security-standards.md), [Observability](./observability.md), [Troubleshooting](./troubleshooting.md), [ADR-0025](../adr/0025-devops-containerization-and-ci-templates.md).

---

## 1. Environment variables: build-time vs runtime

| Kind | Examples | When applied | How to change |
| :--- | :--- | :--- | :--- |
| **Public build-time** | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_WEB_VITALS*` | Inlined into client JS during `next build` / Docker **builder** stage | Rebuild the image or redeploy |
| **Server runtime** | `API_BASE_URL`, `AUTH_*`, `SENTRY_DSN`, `OTEL_*`, `LOG_LEVEL`, `DEPLOYMENT_ENV` | Read when the Node process handles a request | Set in the orchestrator / platform env; no rebuild |
| **Build-and-runtime** | `CSP_MODE`, `CSP_REPORT_*`, `SITE_INDEXING` (also read by Proxy) | Prefer the **same** value at build and start | Rebuild when changing CSP mode |

Rules:

1. Never put secrets in `Dockerfile` `ARG`/`ENV`, Compose checked-in defaults, CI YAML, or Dependabot config.
2. `SKIP_ENV_VALIDATION=true` is only for isolated asset builds (for example the Docker builder). Runtime auth still validates required fields when those features run.
3. Copy `.env.example` → `.env.local` locally. Commit only `.env.example`.

---

## 2. Docker (self-hosted)

Assets live at the application root (`Dockerfile`, `.dockerignore`, `docker-compose.yml`) so P16 can extract them as the `docker` module without path rewrites.

### Build and run

```bash
# From the generated app (or templates/base copy)
docker build -t my-app:local .
docker run --rm -p 3000:3000 \
  -e API_BASE_URL="https://api.example.com" \
  -e AUTH_SECRET="$(openssl rand -base64 32)" \
  my-app:local
```

Local verification of the production image:

```bash
docker compose up --build
curl -fsS http://127.0.0.1:3000/api/health
```

Monorepo maintainers can run `pnpm validate:docker` (builds a temp copy of `templates/base`, probes health and `/en`).

### Image design

- Multi-stage: `deps` → `builder` (`output: "standalone"`) → slim `runner`
- Runs as non-root user `nextjs` (uid 1001)
- `STOPSIGNAL SIGTERM` and Compose `stop_grace_period: 30s`; `instrumentation` logs the signal while Next.js drains HTTP
- `HEALTHCHECK` hits `GET /api/health` (JSON `{ "status": "ok" }` only—no env, versions, or dependency details)
- Public `NEXT_PUBLIC_*` may be passed as **build args**; private values only as **runtime** env / `env_file`

### What not to add

Kubernetes Helm charts, cloud Terraform, and registry push credentials are out of scope for P15.

---

## 3. Vercel

1. Import the Git repository (or deploy the app directory if the monorepo layout differs).
2. Framework preset: **Next.js**. `output: "standalone"` is ignored on Vercel; the platform uses its own output tracing.
3. Set **Environment Variables** in the project settings:
   - Preview / Production: runtime secrets (`AUTH_SECRET`, `API_BASE_URL`, …)
   - Build: any `NEXT_PUBLIC_*` and CSP-related values that must match at build time
4. Do not commit `.env` files. Use Vercel’s encrypted env store.
5. Optional: enable Web Analytics / OTel separately; the template’s OTel stays off until `OTEL_EXPORTER_OTLP_ENDPOINT` or `OTEL_ENABLED=true` is set.
6. Health: platform probes are enough; `/api/health` remains available for external uptime checks.

---

## 4. CI templates (generated apps)

| File | Role |
| :--- | :--- |
| `.github/workflows/ci.yml` | Format, lint, Vitest, typecheck, build, budgets, Playwright, audit, gitleaks, container smoke |
| `.gitlab-ci.yml` | Same gates for GitLab (include or copy) |
| `.github/dependabot.yml` | Weekly npm + Actions updates |

The monorepo keeps its own `.github/workflows/ci.yml` and adds a **Container image** job via `scripts/validate-docker.mjs`. Do not duplicate monorepo quality gates inside the generated-app templates beyond what a standalone app needs.

---

## 5. Checklist before production

- [ ] `NEXT_PUBLIC_APP_URL` is the canonical https origin (rebuild after changes)
- [ ] Runtime secrets injected by the platform, not baked into the image
- [ ] `/api/health` returns `{"status":"ok"}` without sensitive fields
- [ ] Container runs as non-root; stop signal is SIGTERM
- [ ] CSP mode and indexing flags match the deployment environment
- [ ] Dependency audit and secret scan are required checks on the default branch
