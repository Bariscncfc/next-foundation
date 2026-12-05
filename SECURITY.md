# Security Policy

## Supported versions

Next Foundation has not published a stable npm release yet. Security fixes land on `main` and will ship with the first public `v1.0.0` (after the approved P25 Version Packages cut) and subsequent semver releases.

| Line | Support |
| :--- | :--- |
| `main` / pre-release `0.0.0` workspace | Actively hardened |
| Published `>=1.0.0` (after P25) | Supported with patches |

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security reports involving secrets, auth bypasses, or remote code execution.

1. Email or privately contact the repository maintainers (GitHub Security Advisories preferred when enabled on this repository).
2. Include reproduction steps, affected package/template paths, and impact assessment.
3. Allow reasonable time for a fix before public disclosure.

Synthetic secrets in `quality-fixtures/` and standalone validation scripts are intentional test values allowlisted in `.gitleaks.toml` — do not reuse them in production.

## Hardening already in tree

- Security headers / CSP builders and safe error redaction ([security-standards.md](./docs/guides/security-standards.md))
- Auth session cookies, CSRF checks, RBAC helpers ([authentication.md](./docs/guides/authentication.md))
- CI `pnpm audit --audit-level=high` and checksum-pinned gitleaks
- CLI path-traversal / reserved-name guards (P23 regressions)

## Dependency policy

High and critical advisories blocking `pnpm audit --audit-level=high` must be addressed before release. Moderate/low findings are tracked in the [P24 release-readiness checklist](./docs/audits/p24-release-readiness.md).
