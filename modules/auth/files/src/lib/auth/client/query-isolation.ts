// TanStack Query and client store isolation across authentication transitions.
//
// Security invariants:
//   1. Deny-by-default cache retention: every query is treated as private unless explicitly opted
//      in with `meta: { authScope: "public" }`.
//   2. On logout, user switch, or tenant switch:
//      - the monotonic `epoch` increments synchronously;
//      - all in-flight private queries are cancelled (`AbortSignal` aborted);
//      - all cached private query entries and mutation cache entries are removed;
//      - registered user-scoped Zustand stores are reset;
//      - any late promise started under a previous epoch that ignored cancellation is evicted
//        immediately on arrival so stale previous-user responses can never repopulate the cache.
//   3. Query keys carry only `{ userId, tenantId }` scope metadata—never access or refresh tokens.
import type { QueryClient } from "@tanstack/react-query";

import type { AuthUser, PublicSession } from "../types";

export interface AuthQueryScope {
  readonly userId: string;
  readonly tenantId: string | null;
}

const SCOPE_MARKER = "auth-scope";

/** Builds a serializable user + tenant identity key (`"<userId>::<tenantId>"`), or `null` when logged out. */
export function getAuthIdentityKey(
  userOrSession: AuthUser | PublicSession | null | undefined,
): string | null {
  if (userOrSession == null) return null;
  const user: AuthUser = "user" in userOrSession ? userOrSession.user : userOrSession;
  if (!user.id) return null;
  return `${user.id}::${user.tenantId ?? ""}`;
}

/**
 * Prefixes a feature query key with user + tenant ownership metadata (never tokens!).
 *
 * Example: `scopedQueryKey(user, "projects", "list", filters)` ->
 * `["projects", "list", { scope: "auth-scope", userId: "u_1", tenantId: "acme" }, filters]`
 */
export function scopedQueryKey<const TParts extends readonly unknown[]>(
  user: Pick<AuthUser, "id" | "tenantId"> | null | undefined,
  ...parts: TParts
): readonly [
  {
    readonly scope: typeof SCOPE_MARKER;
    readonly userId: string | null;
    readonly tenantId: string | null;
  },
  ...TParts,
] {
  return [
    {
      scope: SCOPE_MARKER,
      userId: user?.id ?? null,
      tenantId: user?.tenantId ?? null,
    },
    ...parts,
  ];
}

interface QueryLike {
  readonly queryKey: readonly unknown[];
  readonly meta?: { readonly authScope?: "private" | "public" } | undefined;
}

/** True for every query that is NOT explicitly marked `meta: { authScope: "public" }`. */
export function isPrivateQuery(query: QueryLike): boolean {
  return query.meta?.authScope !== "public";
}

/** The `"<userId>::<tenantId>"` owner encoded by `scopedQueryKey`, or `null` for an untagged key. */
function scopedIdentityKey(query: QueryLike): string | null {
  const firstSegment = query.queryKey[0];
  if (
    typeof firstSegment === "object" &&
    firstSegment !== null &&
    "scope" in firstSegment &&
    firstSegment.scope === SCOPE_MARKER &&
    "userId" in firstSegment &&
    typeof firstSegment.userId === "string"
  ) {
    const tenant =
      "tenantId" in firstSegment && typeof firstSegment.tenantId === "string"
        ? firstSegment.tenantId
        : "";
    return `${firstSegment.userId}::${tenant}`;
  }
  return null;
}

function queryBelongsToDifferentIdentity(
  query: QueryLike,
  activeIdentityKey: string | null,
): boolean {
  if (!isPrivateQuery(query)) return false;
  if (activeIdentityKey === null) return true;
  const owner = scopedIdentityKey(query);
  return owner !== null && owner !== activeIdentityKey;
}

/** On attach the owner of untagged private entries is unknown, so only the active identity's tagged entries survive. */
function queryIsNotProvablyOwnedBy(query: QueryLike, activeIdentityKey: string | null): boolean {
  if (!isPrivateQuery(query)) return false;
  return activeIdentityKey === null || scopedIdentityKey(query) !== activeIdentityKey;
}

/**
 * Cancels in-flight private queries, removes private query data, clears mutation history, and
 * resets any registered user-scoped client stores while preserving `meta: { authScope: "public" }` queries.
 */
export async function clearPrivateQueryCache(
  queryClient: QueryClient,
  resetStores: readonly (() => void)[] = [],
): Promise<void> {
  await queryClient.cancelQueries({ predicate: isPrivateQuery });
  queryClient.removeQueries({ predicate: isPrivateQuery });
  queryClient.getMutationCache().clear();
  for (const reset of resetStores) {
    reset();
  }
}

export interface AuthCacheGuard {
  readonly epoch: number;
  readonly activeIdentityKey: string | null;
  /** Transitions to `nextIdentity`, purging private cache whenever the identity changed or logged out. */
  transitionIdentity(
    nextSessionOrUser: AuthUser | PublicSession | null | undefined,
  ): Promise<boolean>;
  /** Wraps an async query function so responses resolving after an identity/epoch change are rejected. */
  guardAsync<TResult>(operation: () => Promise<TResult>): Promise<TResult>;
  /** Detaches the `QueryCache` stale-write listener. */
  dispose(): void;
}

/**
 * Attaches an identity-transition controller and stale-response write guard to a `QueryClient`.
 *
 * Even if a custom `queryFn` ignores its `AbortSignal` and resolves after `logout()` or after
 * switching from User A to User B, the cache subscription immediately evicts any private write
 * when logged out or when its scoped identity mismatches the active user/tenant.
 *
 * The guard subscribes to the `QueryCache` as soon as it is created. In React, create it in an
 * effect and `dispose()` it in that effect's cleanup: a guard created during render (`useMemo`,
 * `useState` initializers) can be discarded by React without cleanup and keeps evicting every
 * private write under a stale identity. Attaching removes every private entry that is not tagged
 * with the active identity by `scopedQueryKey` (other users and tenants, and untagged entries whose
 * owner is unknown); public entries are kept.
 */
export function createAuthCacheGuard(
  queryClient: QueryClient,
  options: {
    readonly initialIdentity?: AuthUser | PublicSession | null;
    readonly resetStores?: readonly (() => void)[];
  } = {},
): AuthCacheGuard {
  let currentEpoch = 1;
  let currentIdentityKey = getAuthIdentityKey(options.initialIdentity);
  let clearing = false;
  const staleInFlightHashes = new Set<string>();

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (clearing) return;
    if (event.type !== "updated" && event.type !== "added") return;
    const query: QueryLike & {
      readonly queryHash: string;
      readonly state: { readonly data: unknown; readonly fetchStatus?: string };
    } = event.query;

    // A brand-new fetch started after the transition supersedes any prior stale marker unless its
    // explicit `scopedQueryKey` still belongs to a previous identity.
    if (
      event.type === "updated" &&
      "action" in event &&
      typeof event.action === "object" &&
      event.action !== null &&
      "type" in event.action &&
      event.action.type === "fetch"
    ) {
      staleInFlightHashes.delete(query.queryHash);
    }

    if (query.state.data === undefined) return;

    const isStaleEpochWrite = isPrivateQuery(query) && staleInFlightHashes.has(query.queryHash);

    if (isStaleEpochWrite || queryBelongsToDifferentIdentity(query, currentIdentityKey)) {
      staleInFlightHashes.delete(query.queryHash);
      clearing = true;
      try {
        queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
      } finally {
        clearing = false;
      }
    }
  });

  queryClient.removeQueries({
    predicate: (query) => queryIsNotProvablyOwnedBy(query, currentIdentityKey),
  });

  async function transitionIdentity(
    nextSessionOrUser: AuthUser | PublicSession | null | undefined,
  ): Promise<boolean> {
    const nextKey = getAuthIdentityKey(nextSessionOrUser);
    if (nextKey === currentIdentityKey) {
      return false;
    }

    // Record any private query currently mid-flight under the old identity so that even if its
    // underlying promise ignores `AbortSignal` and resolves after `removeQueries`, its late write
    // will be evicted immediately.
    for (const active of queryClient.getQueryCache().getAll()) {
      if (isPrivateQuery(active) && active.state.fetchStatus === "fetching") {
        staleInFlightHashes.add(active.queryHash);
      }
    }

    const hadPreviousIdentity = currentIdentityKey !== null;
    currentEpoch += 1;
    currentIdentityKey = nextKey;

    // Purge whenever logging out (`nextKey === null`) or switching between two distinct identities/tenants,
    // and also when logging in over any untagged guest cache that is not marked `public`.
    if (hadPreviousIdentity || nextKey === null) {
      await clearPrivateQueryCache(queryClient, options.resetStores);
    } else {
      // Guest -> authenticated: cancel/clear any stale unauthenticated private errors before user queries mount.
      await queryClient.cancelQueries({ predicate: isPrivateQuery });
      queryClient.removeQueries({ predicate: isPrivateQuery });
    }

    return true;
  }

  async function guardAsync<TResult>(operation: () => Promise<TResult>): Promise<TResult> {
    const startedEpoch = currentEpoch;
    const result = await operation();
    if (startedEpoch !== currentEpoch) {
      throw new DOMException("Stale authentication epoch response discarded.", "AbortError");
    }
    return result;
  }

  return {
    get epoch() {
      return currentEpoch;
    },
    get activeIdentityKey() {
      return currentIdentityKey;
    },
    transitionIdentity,
    guardAsync,
    dispose: unsubscribe,
  };
}
