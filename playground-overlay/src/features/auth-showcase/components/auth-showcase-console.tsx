"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useStore } from "zustand";

import { AuthGuard } from "@/components/shared/auth/auth-guard";
import { GuestGuard } from "@/components/shared/auth/guest-guard";
import { PermissionGuard } from "@/components/shared/auth/permission-guard";
import { RoleGuard } from "@/components/shared/auth/role-guard";
import { ContentCard } from "@/components/shared/content/content-card";
import { ForbiddenState } from "@/components/shared/feedback/forbidden-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { usePermission, useRole } from "@/hooks/use-rbac";
import { authGuardLabels } from "@/i18n/labels";
import { Link, localizeHref } from "@/i18n/navigation";
import { scopedQueryKey } from "@/lib/auth/client/query-isolation";

import {
  DEMO_IDENTITY_CARDS,
  type PrivateNotesResponse,
  privateNotesResponseSchema,
  type PublicAnnouncementsResponse,
  publicAnnouncementsSchema,
} from "../schemas/auth-showcase.schema";
import { getNoteSelectionStore } from "../stores/note-selection.store";

async function fetchPrivateNotes(signal: AbortSignal): Promise<PrivateNotesResponse> {
  const response = await fetch("/api/playground/auth-session/notes", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Private notes failed with HTTP ${response.status}`);
  }
  const json: unknown = await response.json();
  return privateNotesResponseSchema.parse(json);
}

async function fetchPublicAnnouncements(signal: AbortSignal): Promise<PublicAnnouncementsResponse> {
  const response = await fetch("/api/playground/auth-session/announcements", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Announcements failed with HTTP ${response.status}`);
  }
  const json: unknown = await response.json();
  return publicAnnouncementsSchema.parse(json);
}

interface StorageSecurityReport {
  readonly localStorageTokenKeys: readonly string[];
  readonly sessionStorageTokenKeys: readonly string[];
  readonly visibleSessionCookies: readonly string[];
  readonly queryCacheContainsSecrets: boolean;
  readonly cachedQueryKeys: readonly string[];
}

const EMPTY_SECURITY_REPORT: StorageSecurityReport = Object.freeze({
  localStorageTokenKeys: [],
  sessionStorageTokenKeys: [],
  visibleSessionCookies: [],
  queryCacheContainsSecrets: false,
  cachedQueryKeys: [],
});

function isSameSecurityReport(left: StorageSecurityReport, right: StorageSecurityReport): boolean {
  return (
    left.queryCacheContainsSecrets === right.queryCacheContainsSecrets &&
    left.localStorageTokenKeys.join("\0") === right.localStorageTokenKeys.join("\0") &&
    left.sessionStorageTokenKeys.join("\0") === right.sessionStorageTokenKeys.join("\0") &&
    left.visibleSessionCookies.join("\0") === right.visibleSessionCookies.join("\0") &&
    left.cachedQueryKeys.join("\0") === right.cachedQueryKeys.join("\0")
  );
}

function inspectBrowserSecurity(
  queryClient: ReturnType<typeof useQueryClient>,
): StorageSecurityReport {
  if (typeof window === "undefined") {
    return EMPTY_SECURITY_REPORT;
  }

  const secretKeyPattern = /(token|secret|session|bearer|refresh)/i;
  const localKeys: string[] = [];
  for (let idx = 0; idx < window.localStorage.length; idx += 1) {
    const key = window.localStorage.key(idx);
    if (key && secretKeyPattern.test(key)) localKeys.push(key);
  }

  const sessionKeys: string[] = [];
  for (let idx = 0; idx < window.sessionStorage.length; idx += 1) {
    const key = window.sessionStorage.key(idx);
    if (key && secretKeyPattern.test(key)) sessionKeys.push(key);
  }

  const visibleCookies = document.cookie
    .split(";")
    .map((entry) => entry.trim().split("=", 1)[0] ?? "")
    .filter((name) => name.includes("nf_") || name.includes("session"));

  const queries = queryClient.getQueryCache().getAll();
  const cachedQueryKeys = queries.map((query) => JSON.stringify(query.queryKey));
  const serializedCache = JSON.stringify(
    queries.map((query) => ({ key: query.queryKey, data: query.state.data })),
  );
  const queryCacheContainsSecrets = /accessToken|refreshToken|"at_|"rt_|"bsess_/i.test(
    serializedCache,
  );

  return {
    localStorageTokenKeys: localKeys,
    sessionStorageTokenKeys: sessionKeys,
    visibleSessionCookies: visibleCookies,
    queryCacheContainsSecrets,
    cachedQueryKeys,
  };
}

export function AuthShowcaseConsole() {
  const {
    status,
    user,
    session,
    roles,
    permissions,
    isAuthenticated,
    error,
    login,
    logout,
    refreshSession,
    revalidateSession,
  } = useAuth();
  const locale = useLocale();
  const tAuth = useTranslations("auth");
  const isAdmin = useRole("admin");
  const canWriteProjects = usePermission("projects:write");
  const queryClient = useQueryClient();

  const selectionStore = getNoteSelectionStore();
  const selectedNoteIds = useStore(selectionStore, (s) => s.selectedNoteIds);
  const toggleNote = useStore(selectionStore, (s) => s.toggleNote);

  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [auditProbeStatus, setAuditProbeStatus] = useState<string | null>(null);
  const [securityReport, setSecurityReport] =
    useState<StorageSecurityReport>(EMPTY_SECURITY_REPORT);

  const privateNotesQuery = useQuery({
    queryKey: scopedQueryKey(user, "auth-showcase", "private-notes"),
    queryFn: ({ signal }) => fetchPrivateNotes(signal),
    enabled: isAuthenticated && user !== null,
  });

  const announcementsQuery = useQuery({
    queryKey: ["auth-showcase", "public-announcements"] as const,
    queryFn: ({ signal }) => fetchPublicAnnouncements(signal),
    meta: { authScope: "public" },
  });

  useEffect(() => {
    let disposed = false;
    let scheduled = false;

    const flushReport = () => {
      scheduled = false;
      if (disposed) return;
      const next = inspectBrowserSecurity(queryClient);
      setSecurityReport((prev) => (isSameSecurityReport(prev, next) ? prev : next));
    };

    const scheduleUpdate = () => {
      if (scheduled || disposed) return;
      scheduled = true;
      queueMicrotask(flushReport);
    };

    scheduleUpdate();
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "added" || event.type === "removed" || event.type === "updated") {
        scheduleUpdate();
      }
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [queryClient, status, user?.id, selectedNoteIds.length]);

  async function switchDemoIdentity(identifier: string, demoSecret: string, label: string) {
    setBusyLabel(`Signing in as ${label}…`);
    setStatusBanner(null);
    try {
      const outcome = await login({
        identifier,
        secret: demoSecret,
        returnTo: localizeHref("/showcase/auth", locale),
      });
      if (outcome.status === "authenticated") {
        setStatusBanner(`Signed in as ${outcome.session.user.name ?? outcome.session.user.id}.`);
      } else {
        setStatusBanner(`Sign-in rejected: ${outcome.error.message}`);
      }
    } finally {
      setBusyLabel(null);
    }
  }

  async function triggerSimulation(
    scenario: "expire-access" | "expire-session" | "outage-on" | "outage-off",
  ) {
    setBusyLabel(`Running ${scenario}…`);
    try {
      const res = await fetch("/api/playground/auth-session/simulate", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scenario }),
      });
      const data: unknown = await res.json().catch(() => ({}));
      const detail =
        typeof data === "object" &&
        data !== null &&
        "message" in data &&
        typeof data.message === "string"
          ? data.message
          : `Scenario ${scenario} applied.`;
      setStatusBanner(detail);
    } finally {
      setBusyLabel(null);
    }
  }

  async function probeAdminRouteHandler() {
    setBusyLabel("Calling POST /api/playground/auth-session/audit-export…");
    try {
      const response = await fetch("/api/playground/auth-session/audit-export", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ format: "json" }),
      });
      const body: unknown = await response.json().catch(() => ({}));
      if (response.ok && typeof body === "object" && body !== null && "summary" in body) {
        setAuditProbeStatus(`HTTP ${response.status}: ${String(body.summary)}`);
      } else if (
        typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "object" &&
        body.error !== null &&
        "message" in body.error
      ) {
        setAuditProbeStatus(`HTTP ${response.status}: ${String(body.error.message)}`);
      } else {
        setAuditProbeStatus(`HTTP ${response.status}`);
      }
    } finally {
      setBusyLabel(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {statusBanner ? (
        <Alert data-testid="auth-status-banner">
          <AlertTitle>Authentication event</AlertTitle>
          <AlertDescription>{statusBanner}</AlertDescription>
        </Alert>
      ) : null}

      {/* 1. Identity switcher + Login / Logout controls */}
      <ContentCard
        as="h2"
        title="1. Demonstration identities & session controls"
        description="Playground-only synthetic accounts demonstrating multi-role, multi-permission, and multi-tenant isolation."
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {DEMO_IDENTITY_CARDS.map((card) => (
              <Button
                key={card.identifier}
                type="button"
                size="sm"
                variant={user?.email === card.identifier ? "default" : "outline"}
                disabled={busyLabel !== null}
                onClick={() =>
                  void switchDemoIdentity(card.identifier, card.demoSecret, card.label)
                }
              >
                {card.label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busyLabel !== null}
              onClick={() =>
                void switchDemoIdentity("ada@demo.example", "wrong-passphrase", "Invalid test")
              }
            >
              Test invalid credentials
            </Button>
            {isAuthenticated ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busyLabel !== null}
                onClick={() => {
                  void (async () => {
                    setBusyLabel("Signing out…");
                    try {
                      const out = await logout({
                        redirectTo: localizeHref("/showcase/auth", locale),
                      });
                      setStatusBanner(
                        `Signed out locally (remoteRevoked=${String(out.remoteRevoked)}, status=${out.revocationStatus}).`,
                      );
                    } finally {
                      setBusyLabel(null);
                    }
                  })();
                }}
              >
                Sign out
              </Button>
            ) : (
              <Button asChild size="sm" variant="outline">
                <Link
                  href={{
                    pathname: "/showcase/auth/login",
                    query: { returnTo: localizeHref("/showcase/auth/protected", locale) },
                  }}
                >
                  Open dedicated sign-in screen
                </Link>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <Button asChild size="sm" variant="link" className="px-0">
              <Link href="/showcase/auth/protected">
                Visit protected route (/showcase/auth/protected)
              </Link>
            </Button>
            <span className="text-muted-foreground">•</span>
            <Button asChild size="sm" variant="link" className="px-0">
              <Link href="/showcase/auth/admin">Visit admin-only route (/showcase/auth/admin)</Link>
            </Button>
          </div>
        </div>
      </ContentCard>

      {/* 2. PublicSession & Security Invariant Inspector */}
      <div className="grid gap-6 lg:grid-cols-2">
        <ContentCard
          as="h2"
          title="2. PublicSession state"
          description="Client-safe session state from useAuth(). Private access and refresh tokens never enter React props or Context."
        >
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Status</dt>
              <dd className="font-mono font-medium" data-testid="auth-current-status">
                {status}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">User</dt>
              <dd className="font-medium" data-testid="auth-current-user">
                {user ? `${user.name} (${user.email})` : "Guest (unauthenticated)"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tenant</dt>
              <dd className="font-mono" data-testid="auth-current-tenant">
                {user?.tenantId ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Session expires</dt>
              <dd className="truncate font-mono text-xs">{session?.expiresAt ?? "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Roles</dt>
              <dd className="mt-1 flex flex-wrap gap-1">
                {roles.length > 0 ? (
                  roles.map((role) => (
                    <Badge key={role} variant="secondary">
                      {role}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground">None</span>
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Permissions</dt>
              <dd className="mt-1 flex flex-wrap gap-1">
                {permissions.length > 0 ? (
                  permissions.map((perm) => (
                    <Badge key={perm} variant="outline" className="font-mono text-xs">
                      {perm}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground">None</span>
                )}
              </dd>
            </div>
          </dl>
          {error ? <p className="mt-3 text-xs text-destructive">{error}</p> : null}
        </ContentCard>

        <ContentCard
          as="h2"
          title="3. Browser credential & storage audit"
          description="Live verification that zero tokens exist in Web Storage, document.cookie, or TanStack Query."
        >
          <ul className="flex flex-col gap-2 text-sm" data-testid="browser-security-audit">
            <li className="flex items-center justify-between gap-2">
              <span>localStorage token keys</span>
              <Badge
                variant={
                  securityReport.localStorageTokenKeys.length === 0 ? "secondary" : "destructive"
                }
              >
                {securityReport.localStorageTokenKeys.length === 0
                  ? "0 (clean)"
                  : securityReport.localStorageTokenKeys.join(", ")}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>sessionStorage token keys</span>
              <Badge
                variant={
                  securityReport.sessionStorageTokenKeys.length === 0 ? "secondary" : "destructive"
                }
              >
                {securityReport.sessionStorageTokenKeys.length === 0
                  ? "0 (clean)"
                  : securityReport.sessionStorageTokenKeys.join(", ")}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>JS-visible session cookies (HttpOnly check)</span>
              <Badge
                variant={
                  securityReport.visibleSessionCookies.length === 0 ? "secondary" : "destructive"
                }
              >
                {securityReport.visibleSessionCookies.length === 0
                  ? "0 (HttpOnly enforced)"
                  : securityReport.visibleSessionCookies.join(", ")}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>TanStack Query cache secret scan</span>
              <Badge
                variant={securityReport.queryCacheContainsSecrets ? "destructive" : "secondary"}
              >
                {securityReport.queryCacheContainsSecrets ? "LEAK DETECTED" : "0 tokens in cache"}
              </Badge>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>Hook checks (useRole / usePermission)</span>
              <span className="font-mono text-xs">
                admin={String(isAdmin)}, projects:write={String(canWriteProjects)}
              </span>
            </li>
          </ul>
        </ContentCard>
      </div>

      {/* 4. Presentational Guards */}
      <ContentCard
        as="h2"
        title="4. Presentational client guards (UX only)"
        description="AuthGuard, GuestGuard, RoleGuard, and PermissionGuard (single, match='any', match='all')."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
              GuestGuard / AuthGuard
            </p>
            <GuestGuard
              fallback={<p className="text-sm">GuestGuard hidden (you are signed in).</p>}
            >
              <p className="text-sm" data-testid="guest-guard-content">
                Visible to guests only: sign in above to unlock workspace panels.
              </p>
            </GuestGuard>
            <div className="mt-2">
              <AuthGuard
                labels={authGuardLabels(tAuth)}
                fallback={
                  <p className="text-xs text-muted-foreground">
                    AuthGuard fallback: sign in to view authenticated member badge.
                  </p>
                }
              >
                <Badge data-testid="auth-guard-badge">Authenticated member content</Badge>
              </AuthGuard>
            </div>
          </div>

          <div className="rounded-lg border p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
              RoleGuard (role=&quot;admin&quot;)
            </p>
            <RoleGuard
              role="admin"
              fallback={
                <p className="text-sm text-muted-foreground" data-testid="role-guard-fallback">
                  Admin role required (hidden for editors, viewers, and guests).
                </p>
              }
            >
              <p className="text-sm font-medium" data-testid="role-guard-content">
                Admin role verified: organization security controls visible.
              </p>
            </RoleGuard>
          </div>

          <div className="rounded-lg border p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
              PermissionGuard (match=&quot;any&quot;: projects:write OR billing:manage)
            </p>
            <PermissionGuard
              permissions={["projects:write", "billing:manage"]}
              match="any"
              fallback={
                <p className="text-sm text-muted-foreground" data-testid="perm-any-fallback">
                  Read-only account: neither projects:write nor billing:manage is granted.
                </p>
              }
            >
              <p className="text-sm font-medium" data-testid="perm-any-content">
                Allowed (Ada &amp; Grace hold projects:write; Linus does not).
              </p>
            </PermissionGuard>
          </div>

          <div className="rounded-lg border p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
              PermissionGuard (match=&quot;all&quot;: projects:write AND billing:manage)
            </p>
            <PermissionGuard
              permissions={["projects:write", "billing:manage"]}
              match="all"
              fallback={
                <ForbiddenState
                  bordered={false}
                  title="Billing & project write required"
                  description="Only identities holding BOTH permissions see this action."
                />
              }
            >
              <p className="text-sm font-medium" data-testid="perm-all-content">
                Both projects:write and billing:manage granted (Ada only).
              </p>
            </PermissionGuard>
          </div>
        </div>
      </ContentCard>

      {/* 5. Token Lifecycle, Expiration, Refresh & Route Handler RBAC */}
      <ContentCard
        as="h2"
        title="5. Session expiration, token rotation & Route Handler RBAC"
        description="Simulate access-token or full-session expiry on the backend, then observe automatic single-flight refresh + replay or expired-session teardown."
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isAuthenticated || busyLabel !== null}
              onClick={() => void triggerSimulation("expire-access")}
            >
              1a. Expire access token (keep refresh token)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isAuthenticated || busyLabel !== null}
              onClick={() => {
                void (async () => {
                  await privateNotesQuery.refetch();
                  setStatusBanner(
                    "Refetched private notes: expired access token triggered single-flight refresh + 1 replay.",
                  );
                })();
              }}
            >
              1b. Refetch private notes (triggers silent refresh)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isAuthenticated || busyLabel !== null}
              onClick={() => {
                void (async () => {
                  const renewed = await refreshSession();
                  setStatusBanner(
                    renewed
                      ? `Explicit refreshSession() succeeded for ${renewed.user.name}.`
                      : "Refresh rejected; session cleared.",
                  );
                })();
              }}
            >
              Explicit refreshSession()
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isAuthenticated || busyLabel !== null}
              onClick={() => void triggerSimulation("expire-session")}
            >
              2a. Expire entire session
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyLabel !== null}
              onClick={() => {
                void (async () => {
                  const current = await revalidateSession();
                  setStatusBanner(
                    current
                      ? `Session active for ${current.user.name}.`
                      : "Session expired or unauthenticated; transitioned to guest state.",
                  );
                })();
              }}
            >
              2b. Revalidate session
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t pt-3">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busyLabel !== null}
              onClick={() => void probeAdminRouteHandler()}
            >
              Probe POST /api/playground/auth-session/audit-export (requires audit:read)
            </Button>
            {auditProbeStatus ? (
              <span className="font-mono text-xs" data-testid="audit-probe-result">
                {auditProbeStatus}
              </span>
            ) : null}
          </div>
        </div>
      </ContentCard>

      {/* 6. User-specific Query Cache Isolation & Store Reset */}
      <ContentCard
        as="h2"
        title="6. User- & tenant-scoped TanStack Query cache isolation"
        description="Private queries are keyed by { userId, tenantId } (never tokens) and purged immediately on logout or identity switch, while authScope='public' queries survive."
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Private workspace notes</h3>
              {privateNotesQuery.data ? (
                <Badge variant="outline" data-testid="notes-rotation-badge">
                  Token rotations: {privateNotesQuery.data.rotationCount}
                </Badge>
              ) : null}
            </div>

            {!isAuthenticated ? (
              <p className="text-sm text-muted-foreground" data-testid="private-notes-guest">
                Sign in to load user-scoped private notes. Previous-user private cache entries are
                purged on logout.
              </p>
            ) : privateNotesQuery.isPending ? (
              <LoadingState label="Loading private notes…" />
            ) : privateNotesQuery.isError ? (
              <p className="text-sm text-destructive">
                Could not load private notes (session may have expired).
              </p>
            ) : (
              <div className="flex flex-col gap-2" data-testid="private-notes-list">
                <p className="text-xs text-muted-foreground">
                  Owner: <strong>{privateNotesQuery.data.ownerName}</strong> • Tenant:{" "}
                  <code className="font-mono">{privateNotesQuery.data.tenantId}</code> • Selected in
                  Zustand store: <code className="font-mono">{selectedNoteIds.length}</code>
                </p>
                <ul className="flex flex-col gap-2">
                  {privateNotesQuery.data.notes.map((note) => {
                    const selected = selectedNoteIds.includes(note.id);
                    return (
                      <li
                        key={note.id}
                        className="flex items-center justify-between gap-2 rounded-md border p-2.5 text-sm"
                      >
                        <div>
                          <p className="font-medium">{note.title}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {note.classification}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={selected ? "default" : "outline"}
                          onClick={() => toggleNote(note.id)}
                        >
                          {selected ? "Selected" : "Select"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">
              Public announcements (meta.authScope = &quot;public&quot;)
            </h3>
            {announcementsQuery.data ? (
              <ul className="flex flex-col gap-2 text-sm" data-testid="public-announcements-list">
                {announcementsQuery.data.announcements.map((item) => (
                  <li key={item.id} className="rounded-md border p-2.5 text-muted-foreground">
                    {item.title}
                  </li>
                ))}
              </ul>
            ) : (
              <LoadingState label="Loading public announcements…" />
            )}

            <div className="mt-2 rounded-md bg-muted/50 p-3">
              <p className="mb-1 text-xs font-semibold text-muted-foreground">
                Active QueryClient cache keys ({securityReport.cachedQueryKeys.length})
              </p>
              <ul
                className="flex flex-col gap-1 font-mono text-xs break-all"
                data-testid="active-query-keys"
              >
                {securityReport.cachedQueryKeys.map((key) => (
                  <li key={key}>{key}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </ContentCard>
    </div>
  );
}
