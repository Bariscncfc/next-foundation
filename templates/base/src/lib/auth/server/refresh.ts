import "server-only";

import type { AuthAdapter } from "../contracts";
import { AuthenticationError, normalizeAdapterError } from "../errors";
import type { Session } from "../types";
import { isTimestampExpired, sanitizeAuthUser } from "../types";

export interface RefreshExecutionInput {
  readonly session: Session;
  readonly adapter: AuthAdapter;
  readonly signal?: AbortSignal;
  /** Optional check returning the currently active cookie session ID to detect concurrent replacement. */
  readonly getActiveSessionId?: () => string | undefined | Promise<string | undefined>;
  /** Optional callback persisting the rotated `Session` (only inside Server Actions / Route Handlers). */
  readonly onSessionRotated?: (nextSession: Session) => void | Promise<void>;
}

export interface RefreshCoordinatorOptions {
  /** Maximum distinct sessions refreshing simultaneously in this Node.js process. Default `1024`. */
  readonly maxConcurrentSessions?: number;
  /** Maximum concurrent callers awaiting the same session's single-flight refresh. Default `32`. */
  readonly maxWaitersPerSession?: number;
  /** Bounded tombstone history of logged-out or superseded session IDs. Default `2048`. */
  readonly maxInvalidatedHistory?: number;
  /** Deadline in milliseconds for one upstream refresh call. Default `10000`. */
  readonly refreshTimeoutMs?: number;
}

interface InFlightRefresh {
  readonly promise: Promise<Session>;
  readonly controller: AbortController;
  waiterCount: number;
  activeWaiters: number;
}

export interface RefreshCoordinator {
  /** Executes or joins an in-flight refresh isolated strictly to `input.session.id`. */
  refresh(input: RefreshExecutionInput): Promise<Session>;
  /** Marks `sessionId` invalidated (on logout or login replacement) so in-flight refreshes abort/discard. */
  invalidateSession(sessionId: string): void;
  /** Number of active single-flight refreshes in this process (for diagnostics/tests). */
  readonly activeCount: number;
}

function isAbortSignalAborted(signal: AbortSignal | undefined): boolean {
  return signal !== undefined && signal.aborted;
}

/**
 * Process-local single-flight refresh coordinator isolated by internal `session.id`.
 *
 * Guarantees within one Node.js server process:
 *   - User A and User B never share refresh promises or refreshed credentials.
 *   - Simultaneous 401/expired requests of the same session share one `adapter.refresh` call.
 *   - Cancelling one caller rejects only that caller unless every caller awaiting the refresh aborts.
 *   - Logging out or replacing a session while refresh is in flight aborts/discards the stale result.
 *   - Coordination state is always cleaned up after completion or failure, and queue sizes are bounded.
 *
 * Scope note: process-local coordination cannot synchronize across multiple serverless instances
 * or separate replicas. Backends that rotate one-time refresh tokens should allow a brief reuse
 * grace window or use server-side opaque sessions for multi-replica deployments.
 */
export function createRefreshCoordinator(
  options: RefreshCoordinatorOptions = {},
): RefreshCoordinator {
  const maxConcurrentSessions = options.maxConcurrentSessions ?? 1024;
  const maxWaitersPerSession = options.maxWaitersPerSession ?? 32;
  const maxInvalidatedHistory = options.maxInvalidatedHistory ?? 2048;
  const refreshTimeoutMs = options.refreshTimeoutMs ?? 10_000;

  const inFlight = new Map<string, InFlightRefresh>();
  const invalidatedIds = new Set<string>();
  const invalidatedOrder: string[] = [];

  function recordInvalidated(sessionId: string): void {
    if (!sessionId || invalidatedIds.has(sessionId)) return;
    invalidatedIds.add(sessionId);
    invalidatedOrder.push(sessionId);
    while (invalidatedOrder.length > maxInvalidatedHistory) {
      const oldest = invalidatedOrder.shift();
      if (oldest !== undefined) invalidatedIds.delete(oldest);
    }
  }

  function invalidateSession(sessionId: string): void {
    recordInvalidated(sessionId);
    const running = inFlight.get(sessionId);
    if (running !== undefined) {
      running.controller.abort(new AuthenticationError({ kind: "unauthenticated" }));
      inFlight.delete(sessionId);
    }
  }

  async function runSingleFlight(input: RefreshExecutionInput): Promise<Session> {
    const { session, adapter } = input;
    const refreshFn = adapter.refresh;
    if (!adapter.capabilities.refresh || typeof refreshFn !== "function") {
      throw new AuthenticationError({ kind: "refresh-rejected" });
    }

    const credentials = session.credentials;
    if (
      credentials === undefined ||
      (credentials.refreshToken === undefined && credentials.sessionId === undefined)
    ) {
      throw new AuthenticationError({ kind: "refresh-rejected" });
    }

    if (isTimestampExpired(credentials.refreshTokenExpiresAt)) {
      throw new AuthenticationError({ kind: "refresh-rejected" });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort(new AuthenticationError({ kind: "unavailable", retryable: true }));
    }, refreshTimeoutMs);

    const execution = (async (): Promise<Session> => {
      try {
        const refreshed = await refreshFn({
          sessionId: credentials.sessionId,
          refreshToken: credentials.refreshToken,
          accessToken: credentials.accessToken,
          signal: controller.signal,
        });

        // Re-check whether logout or session replacement happened while awaiting the backend.
        if (invalidatedIds.has(session.id)) {
          throw new AuthenticationError({ kind: "unauthenticated" });
        }

        if (input.getActiveSessionId !== undefined) {
          const activeId = await input.getActiveSessionId();
          if (activeId !== undefined && activeId !== session.id) {
            throw new AuthenticationError({ kind: "unauthenticated" });
          }
        }

        const nowIso = new Date().toISOString();
        if (isTimestampExpired(refreshed.expiresAt)) {
          throw new AuthenticationError({ kind: "refresh-rejected" });
        }

        const nextSession: Session = {
          // Preserve internal `session.id` across token refreshes of the same login session;
          // login creates a brand-new `session.id` to prevent session fixation.
          id: session.id,
          user: sanitizeAuthUser(refreshed.user),
          issuedAt: refreshed.issuedAt ?? session.issuedAt ?? nowIso,
          expiresAt: refreshed.expiresAt,
          credentials: {
            ...(refreshed.sessionId !== undefined
              ? { sessionId: refreshed.sessionId }
              : credentials.sessionId !== undefined
                ? { sessionId: credentials.sessionId }
                : {}),
            ...(refreshed.accessToken !== undefined ? { accessToken: refreshed.accessToken } : {}),
            // Support refresh token rotation: prefer the newly issued refresh token, fall back only when unrotated.
            ...(refreshed.refreshToken !== undefined
              ? { refreshToken: refreshed.refreshToken }
              : credentials.refreshToken !== undefined
                ? { refreshToken: credentials.refreshToken }
                : {}),
            ...(refreshed.accessTokenExpiresAt !== undefined
              ? { accessTokenExpiresAt: refreshed.accessTokenExpiresAt }
              : {}),
            ...(refreshed.refreshTokenExpiresAt !== undefined
              ? { refreshTokenExpiresAt: refreshed.refreshTokenExpiresAt }
              : credentials.refreshTokenExpiresAt !== undefined
                ? { refreshTokenExpiresAt: credentials.refreshTokenExpiresAt }
                : {}),
          },
        };

        if (invalidatedIds.has(session.id)) {
          throw new AuthenticationError({ kind: "unauthenticated" });
        }

        if (input.onSessionRotated !== undefined) {
          await input.onSessionRotated(nextSession);
        }

        return nextSession;
      } catch (error) {
        if (invalidatedIds.has(session.id)) {
          throw new AuthenticationError({ kind: "unauthenticated", cause: error });
        }
        if (controller.signal.aborted && controller.signal.reason instanceof AuthenticationError) {
          throw controller.signal.reason;
        }
        throw normalizeAdapterError(error, "refresh");
      } finally {
        clearTimeout(timeoutId);
        inFlight.delete(session.id);
      }
    })();

    const entry: InFlightRefresh = {
      controller,
      waiterCount: 0,
      activeWaiters: 0,
      promise: execution,
    };
    inFlight.set(session.id, entry);
    return entry.promise;
  }

  async function refresh(input: RefreshExecutionInput): Promise<Session> {
    if (isAbortSignalAborted(input.signal)) {
      throw new AuthenticationError({ kind: "cancelled", cause: input.signal?.reason });
    }

    const sessionId = input.session.id;
    if (!sessionId || invalidatedIds.has(sessionId)) {
      throw new AuthenticationError({ kind: "unauthenticated" });
    }

    let current = inFlight.get(sessionId);
    if (current === undefined) {
      if (inFlight.size >= maxConcurrentSessions) {
        throw new AuthenticationError({
          kind: "unavailable",
          retryable: true,
        });
      }
      void runSingleFlight(input).catch(() => {
        // Handled per awaiting caller below.
      });
      current = inFlight.get(sessionId);
      if (current === undefined) {
        return runSingleFlight(input);
      }
    }

    if (current.waiterCount >= maxWaitersPerSession) {
      throw new AuthenticationError({
        kind: "unavailable",
        retryable: true,
      });
    }

    current.waiterCount += 1;
    current.activeWaiters += 1;

    return new Promise<Session>((resolve, reject) => {
      let settled = false;

      const onCallerAbort = () => {
        if (settled) return;
        settled = true;
        current.activeWaiters = Math.max(0, current.activeWaiters - 1);
        if (current.activeWaiters === 0) {
          current.controller.abort(new AuthenticationError({ kind: "cancelled" }));
        }
        reject(new AuthenticationError({ kind: "cancelled", cause: input.signal?.reason }));
      };

      if (input.signal !== undefined) {
        if (input.signal.aborted) {
          onCallerAbort();
          return;
        }
        input.signal.addEventListener("abort", onCallerAbort, { once: true });
      }

      current.promise.then(
        (nextSession) => {
          if (settled) return;
          settled = true;
          if (input.signal !== undefined) {
            input.signal.removeEventListener("abort", onCallerAbort);
          }
          resolve(nextSession);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          if (input.signal !== undefined) {
            input.signal.removeEventListener("abort", onCallerAbort);
          }
          reject(
            error instanceof AuthenticationError ? error : normalizeAdapterError(error, "refresh"),
          );
        },
      );
    });
  }

  return Object.freeze({
    refresh,
    invalidateSession,
    get activeCount() {
      return inFlight.size;
    },
  });
}
