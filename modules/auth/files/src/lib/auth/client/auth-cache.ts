// No-op query-cache adapters. Overwritten by `auth-cache.query.ts` when `query` is selected.
import type { AuthUser, PublicSession } from "../types";

export interface AuthCacheGuard {
  readonly epoch: number;
  readonly activeIdentityKey: string | null;
  transitionIdentity(
    nextSessionOrUser: AuthUser | PublicSession | null | undefined,
  ): Promise<boolean>;
  guardAsync<TResult>(operation: () => Promise<TResult>): Promise<TResult>;
  dispose(): void;
}

/** Without TanStack Query, there is no shared client cache to clear. */
export function useAuthQueryClient(): null {
  return null;
}

export async function clearPrivateQueryCache(
  _queryClient: unknown,
  resetStores: readonly (() => void)[] = [],
): Promise<void> {
  for (const reset of resetStores) {
    reset();
  }
}

export function createAuthCacheGuard(
  _queryClient: unknown,
  _options: {
    readonly initialIdentity?: AuthUser | PublicSession | null;
    readonly resetStores?: readonly (() => void)[];
  } = {},
): AuthCacheGuard {
  return {
    epoch: 1,
    activeIdentityKey: null,
    async transitionIdentity() {
      return false;
    },
    async guardAsync(operation) {
      return operation();
    },
    dispose() {},
  };
}
