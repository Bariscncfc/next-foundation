"use client";

import { type QueryClient, useQueryClient } from "@tanstack/react-query";

import type { AuthUser, PublicSession } from "../types";
import {
  type AuthCacheGuard,
  clearPrivateQueryCache as clearPrivateQueryCacheImpl,
  createAuthCacheGuard as createAuthCacheGuardImpl,
} from "./query-isolation";

export type { AuthCacheGuard };

export function useAuthQueryClient(): QueryClient {
  return useQueryClient();
}

export async function clearPrivateQueryCache(
  queryClient: QueryClient | null,
  resetStores: readonly (() => void)[] = [],
): Promise<void> {
  if (queryClient === null) {
    for (const reset of resetStores) reset();
    return;
  }
  await clearPrivateQueryCacheImpl(queryClient, resetStores);
}

export function createAuthCacheGuard(
  queryClient: QueryClient | null,
  options: {
    readonly initialIdentity?: AuthUser | PublicSession | null;
    readonly resetStores?: readonly (() => void)[];
  } = {},
): AuthCacheGuard {
  if (queryClient === null) {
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
  return createAuthCacheGuardImpl(queryClient, options);
}
