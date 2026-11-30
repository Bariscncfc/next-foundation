// Controlled playground-only authentication & private-resource fixture store.
//
// WARNING: Demonstration fixtures ONLY. Located in `playground-overlay/` and never included in
// `templates/base` or standalone generated applications (`pnpm validate:standalone` verifies this).
import { randomBytes } from "node:crypto";

import type { FetchLike } from "@/lib/api/types";
import type { AuthUser } from "@/lib/auth/types";

export interface DemoAccount {
  readonly identifier: string;
  readonly demoSecret: string;
  readonly label: string;
  readonly summary: string;
  readonly user: AuthUser;
  readonly privateNotes: readonly {
    readonly id: string;
    readonly title: string;
    readonly classification: string;
  }[];
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = Object.freeze([
  {
    identifier: "ada@demo.example",
    demoSecret: "demo-admin-pass",
    label: "Ada Lovelace (Admin)",
    summary: "Full administrative access in tenant acme-corp (audit, billing, projects, members).",
    user: {
      id: "usr_demo_ada",
      email: "ada@demo.example",
      name: "Ada Lovelace",
      roles: ["admin"],
      permissions: [
        "workspace:read",
        "projects:read",
        "projects:write",
        "projects:delete",
        "members:read",
        "members:manage",
        "billing:manage",
        "audit:read",
      ],
      tenantId: "acme-corp",
    },
    privateNotes: [
      {
        id: "note_ada_1",
        title: "Q4 Board Security Review (Ada private)",
        classification: "acme-corp / admin-confidential",
      },
      {
        id: "note_ada_2",
        title: "Enterprise SSO Migration Plan",
        classification: "acme-corp / internal",
      },
    ],
  },
  {
    identifier: "grace@demo.example",
    demoSecret: "demo-editor-pass",
    label: "Grace Hopper (Editor)",
    summary: "Project read/write access in tenant acme-corp; no admin or billing permissions.",
    user: {
      id: "usr_demo_grace",
      email: "grace@demo.example",
      name: "Grace Hopper",
      roles: ["editor"],
      permissions: ["workspace:read", "projects:read", "projects:write", "members:read"],
      tenantId: "acme-corp",
    },
    privateNotes: [
      {
        id: "note_grace_1",
        title: "Compiler Pipeline Roadmap (Grace private)",
        classification: "acme-corp / engineering",
      },
    ],
  },
  {
    identifier: "linus@demo.example",
    demoSecret: "demo-viewer-pass",
    label: "Linus Viewer (Read-only, Tenant B)",
    summary: "Read-only viewer in separate tenant globex-inc; cannot write projects or view admin.",
    user: {
      id: "usr_demo_linus",
      email: "linus@demo.example",
      name: "Linus Viewer",
      roles: ["viewer"],
      permissions: ["workspace:read", "projects:read"],
      tenantId: "globex-inc",
    },
    privateNotes: [
      {
        id: "note_linus_1",
        title: "Globex Read-Only Digest (Linus private)",
        classification: "globex-inc / viewer",
      },
    ],
  },
]);

interface IssuedBackendSession {
  readonly backendSessionId: string;
  readonly userId: string;
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAtMs: number;
  sessionExpiresAtMs: number;
  rotationCount: number;
}

interface FixtureBackendState {
  readonly sessionsById: Map<string, IssuedBackendSession>;
  readonly sessionIdByAccess: Map<string, string>;
  readonly sessionIdByRefresh: Map<string, string>;
  simulateOutage: boolean;
  refreshCallCount: number;
}

const globalFixtureKey = Symbol.for("next-foundation.playground.authFixtureState");

function getFixtureState(): FixtureBackendState {
  const globalRecord = globalThis as unknown as Record<symbol, FixtureBackendState | undefined>;
  let state = globalRecord[globalFixtureKey];
  if (state === undefined) {
    state = {
      sessionsById: new Map(),
      sessionIdByAccess: new Map(),
      sessionIdByRefresh: new Map(),
      simulateOutage: false,
      refreshCallCount: 0,
    };
    globalRecord[globalFixtureKey] = state;
  }
  return state;
}

function makeToken(prefix: string): string {
  return `${prefix}_${randomBytes(18).toString("base64url")}`;
}

function findAccountById(userId: string): DemoAccount | undefined {
  return DEMO_ACCOUNTS.find((entry) => entry.user.id === userId);
}

function findAccountByCredentials(identifier: string, secret: string): DemoAccount | undefined {
  const normalized = identifier.trim().toLowerCase();
  return DEMO_ACCOUNTS.find(
    (entry) => entry.identifier.toLowerCase() === normalized && entry.demoSecret === secret,
  );
}

function readBearerToken(headers: Headers): string | undefined {
  const raw = headers.get("authorization");
  if (!raw) return undefined;
  const match = /^Bearer\s+(\S+)$/i.exec(raw.trim());
  return match?.[1];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

export function expireActiveAccessTokensInFixture(): number {
  const state = getFixtureState();
  let updated = 0;
  const pastMs = Date.now() - 60_000;
  for (const record of state.sessionsById.values()) {
    record.accessTokenExpiresAtMs = pastMs;
    updated += 1;
  }
  return updated;
}

export function expireAllSessionsInFixture(): number {
  const state = getFixtureState();
  let updated = 0;
  const pastMs = Date.now() - 60_000;
  for (const record of state.sessionsById.values()) {
    record.accessTokenExpiresAtMs = pastMs;
    record.sessionExpiresAtMs = pastMs;
    updated += 1;
  }
  return updated;
}

export function setFixtureOutageMode(enabled: boolean): void {
  getFixtureState().simulateOutage = enabled;
}

export function getFixtureDiagnostics(): {
  readonly activeBackendSessions: number;
  readonly refreshCallCount: number;
  readonly simulateOutage: boolean;
} {
  const state = getFixtureState();
  return {
    activeBackendSessions: state.sessionsById.size,
    refreshCallCount: state.refreshCallCount,
    simulateOutage: state.simulateOutage,
  };
}

/**
 * Deterministic in-process HTTP dispatcher simulating an external REST auth & resource backend.
 * Exercises the complete P6 `HttpClient` pipeline (`Response`, status codes, Problem Details,
 * JSON bodies, headers, and `AbortSignal`) without requiring an external server or fixed port.
 */
export const fixtureBackendFetch: FetchLike = async (input, init) => {
  if (init?.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }

  const state = getFixtureState();
  if (state.simulateOutage) {
    return jsonResponse(
      {
        type: "https://api.example.com/problems/service-unavailable",
        title: "Upstream identity service unavailable",
        status: 503,
        code: "identity_unavailable",
      },
      503,
    );
  }

  const url = new URL(input);
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = new Headers(init?.headers);
  const path = url.pathname.replace(/^\/v1/, "");

  const parseBody = (): Record<string, unknown> => {
    if (typeof init?.body !== "string" || init.body === "") return {};
    try {
      const parsed: unknown = JSON.parse(init.body);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  };

  if (method === "POST" && path === "/auth/login") {
    const body = parseBody();
    const identifier = typeof body.identifier === "string" ? body.identifier : "";
    const secret = typeof body.secret === "string" ? body.secret : "";
    const account = findAccountByCredentials(identifier, secret);

    if (account === undefined) {
      return jsonResponse(
        {
          type: "https://api.example.com/problems/invalid-credentials",
          status: 401,
          code: "invalid_credentials",
        },
        401,
      );
    }

    const now = Date.now();
    const backendSessionId = makeToken("bsess");
    const accessToken = makeToken("at");
    const refreshToken = makeToken("rt");
    const accessTokenExpiresAtMs = now + 15 * 60 * 1000;
    const sessionExpiresAtMs = now + 2 * 60 * 60 * 1000;

    const sessionRecord: IssuedBackendSession = {
      backendSessionId,
      userId: account.user.id,
      accessToken,
      refreshToken,
      accessTokenExpiresAtMs,
      sessionExpiresAtMs,
      rotationCount: 0,
    };

    state.sessionsById.set(backendSessionId, sessionRecord);
    state.sessionIdByAccess.set(accessToken, backendSessionId);
    state.sessionIdByRefresh.set(refreshToken, backendSessionId);

    return jsonResponse({
      user: account.user,
      sessionId: backendSessionId,
      accessToken,
      refreshToken,
      issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(sessionExpiresAtMs).toISOString(),
      accessTokenExpiresAt: new Date(accessTokenExpiresAtMs).toISOString(),
      refreshTokenExpiresAt: new Date(sessionExpiresAtMs).toISOString(),
    });
  }

  if (method === "GET" && path === "/auth/session") {
    const bearer = readBearerToken(headers);
    if (!bearer) {
      return jsonResponse({ status: 401, code: "missing_token" }, 401);
    }
    const backendId = state.sessionIdByAccess.get(bearer);
    const record = backendId === undefined ? undefined : state.sessionsById.get(backendId);
    if (record === undefined) {
      return jsonResponse({ status: 401, code: "invalid_token" }, 401);
    }

    const now = Date.now();
    if (record.sessionExpiresAtMs <= now || record.accessTokenExpiresAtMs <= now) {
      return jsonResponse({ status: 401, code: "token_expired" }, 401);
    }

    const account = findAccountById(record.userId);
    if (account === undefined) {
      return jsonResponse({ status: 401, code: "unknown_user" }, 401);
    }

    return jsonResponse({
      authenticated: true,
      user: account.user,
      sessionId: record.backendSessionId,
      expiresAt: new Date(record.sessionExpiresAtMs).toISOString(),
    });
  }

  if (method === "POST" && path === "/auth/refresh") {
    const body = parseBody();
    const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken : "";
    const backendId = state.sessionIdByRefresh.get(refreshToken);
    const record = backendId === undefined ? undefined : state.sessionsById.get(backendId);

    if (record === undefined) {
      return jsonResponse({ status: 401, code: "refresh_revoked" }, 401);
    }

    const now = Date.now();
    if (record.sessionExpiresAtMs <= now) {
      state.sessionIdByAccess.delete(record.accessToken);
      state.sessionIdByRefresh.delete(record.refreshToken);
      state.sessionsById.delete(record.backendSessionId);
      return jsonResponse({ status: 401, code: "session_expired" }, 401);
    }

    const account = findAccountById(record.userId);
    if (account === undefined) {
      return jsonResponse({ status: 401, code: "unknown_user" }, 401);
    }

    // One-time refresh token rotation.
    state.sessionIdByAccess.delete(record.accessToken);
    state.sessionIdByRefresh.delete(record.refreshToken);

    const nextAccessToken = makeToken("at");
    const nextRefreshToken = makeToken("rt");
    record.accessToken = nextAccessToken;
    record.refreshToken = nextRefreshToken;
    record.accessTokenExpiresAtMs = now + 15 * 60 * 1000;
    record.rotationCount += 1;
    state.refreshCallCount += 1;

    state.sessionIdByAccess.set(nextAccessToken, record.backendSessionId);
    state.sessionIdByRefresh.set(nextRefreshToken, record.backendSessionId);

    return jsonResponse({
      user: account.user,
      sessionId: record.backendSessionId,
      accessToken: nextAccessToken,
      refreshToken: nextRefreshToken,
      issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(record.sessionExpiresAtMs).toISOString(),
      accessTokenExpiresAt: new Date(record.accessTokenExpiresAtMs).toISOString(),
      refreshTokenExpiresAt: new Date(record.sessionExpiresAtMs).toISOString(),
    });
  }

  if (method === "POST" && path === "/auth/logout") {
    const body = parseBody();
    const bearer = readBearerToken(headers);
    const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken : undefined;
    const sessionId =
      typeof body.sessionId === "string"
        ? body.sessionId
        : ((bearer ? state.sessionIdByAccess.get(bearer) : undefined) ??
          (refreshToken ? state.sessionIdByRefresh.get(refreshToken) : undefined));

    if (sessionId !== undefined) {
      const existing = state.sessionsById.get(sessionId);
      if (existing !== undefined) {
        state.sessionIdByAccess.delete(existing.accessToken);
        state.sessionIdByRefresh.delete(existing.refreshToken);
        state.sessionsById.delete(sessionId);
      }
    }
    return new Response(null, { status: 204 });
  }

  if (method === "GET" && path === "/private-notes") {
    const bearer = readBearerToken(headers);
    const backendId = bearer ? state.sessionIdByAccess.get(bearer) : undefined;
    const record = backendId ? state.sessionsById.get(backendId) : undefined;
    const now = Date.now();
    if (!record || record.sessionExpiresAtMs <= now || record.accessTokenExpiresAtMs <= now) {
      return jsonResponse({ status: 401, code: "token_expired" }, 401);
    }
    const account = findAccountById(record.userId);
    if (!account) {
      return jsonResponse({ status: 401, code: "unknown_user" }, 401);
    }
    return jsonResponse({
      ownerId: account.user.id,
      ownerName: account.user.name ?? account.user.id,
      tenantId: account.user.tenantId ?? "default",
      rotationCount: record.rotationCount,
      notes: account.privateNotes,
    });
  }

  if (method === "GET" && path === "/announcements") {
    return jsonResponse({
      announcements: [
        {
          id: "ann_1",
          title: "Scheduled maintenance window: Sunday 02:00 UTC (public cache)",
        },
        {
          id: "ann_2",
          title: "Next Foundation P8 security baseline active (public cache)",
        },
      ],
    });
  }

  return jsonResponse({ status: 404, code: "not_found" }, 404);
};
