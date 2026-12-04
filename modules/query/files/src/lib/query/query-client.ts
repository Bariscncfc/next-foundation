// QueryClient factory and lifecycle.
//
//   - `createQueryClient()` always returns a new, isolated client (use it for tests, one-off
//     hydration boundaries, and anything that must not share a cache).
//   - `getQueryClient(partition)` is for the provider: a new client for every server render (never
//     a module singleton, so nothing leaks between requests or users) and one stable client per
//     partition (the locale) in the browser (so a Suspense re-render cannot throw the cache away).
//   - `getServerQueryClient()` in `./server.ts` is the request-scoped variant for Server Components.
//
// The defaults are a starting point, not a universal requirement: override any of them with
// `createQueryClient({ defaultOptions })`, or per query.
import {
  type DefaultOptions,
  defaultShouldDehydrateQuery,
  environmentManager,
  QueryClient,
} from "@tanstack/react-query";

import {
  getQueryRetryDelayMs,
  type QueryRetryOptions,
  resolveQueryRetryPolicy,
  shouldRetryQuery,
} from "./retry.ts";

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: {
      /** `false` keeps the query out of `dehydrate()`: it never leaves the server. */
      readonly dehydrate?: boolean;
      /**
       * Visibility scope across authentication transitions. Queries default to `"private"` and
       * are cancelled and purged on logout or user/tenant switch unless explicitly set to `"public"`.
       */
      readonly authScope?: "private" | "public";
    };
  }
}

export interface QueryClientConfig {
  /** Merged per section (`queries`, `mutations`, `dehydrate`, `hydrate`) over the defaults. */
  readonly defaultOptions?: DefaultOptions;
  readonly retry?: QueryRetryOptions;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;

function createDefaultOptions(retry: QueryRetryOptions | undefined): DefaultOptions {
  const policy = resolveQueryRetryPolicy(retry);
  const isServer = environmentManager.isServer();
  return {
    queries: {
      staleTime: MINUTE,
      // The server client lives for one request. Without a finite timer nothing keeps it alive
      // after the response (query-core's own server default), so the cache cannot outlive it.
      gcTime: isServer ? Infinity : 5 * MINUTE,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      refetchOnMount: true,
      // Prefetching must not delay the response; the browser fetches (and retries) after hydration.
      retry: isServer
        ? false
        : (failureCount, error) => shouldRetryQuery(failureCount, error, policy),
      retryDelay: (failureCount, error) => getQueryRetryDelayMs(failureCount, error, policy),
    },
    mutations: {
      retry: false,
    },
    dehydrate: {
      shouldDehydrateQuery: (query) =>
        defaultShouldDehydrateQuery(query) && query.meta?.dehydrate !== false,
    },
  };
}

export function createQueryClient(config: QueryClientConfig = {}): QueryClient {
  const defaults = createDefaultOptions(config.retry);
  const overrides = config.defaultOptions ?? {};
  return new QueryClient({
    defaultOptions: {
      queries: { ...defaults.queries, ...overrides.queries },
      mutations: { ...defaults.mutations, ...overrides.mutations },
      dehydrate: { ...defaults.dehydrate, ...overrides.dehydrate },
      hydrate: { ...defaults.hydrate, ...overrides.hydrate },
    },
  });
}

let browserQueryClient: QueryClient | undefined;
let browserPartition: string | undefined;

/**
 * `partition` separates caches that must never be mixed; the provider passes the locale. The
 * browser client survives client-side navigation, so without it a query whose key lacks the locale
 * would show data fetched for the previous locale after a language switch. When the partition
 * changes, a new client replaces the old one (whose entries are then garbage-collected).
 */
export function getQueryClient(partition?: string): QueryClient {
  if (environmentManager.isServer()) return createQueryClient();
  if (browserQueryClient === undefined || browserPartition !== partition) {
    browserQueryClient = createQueryClient();
    browserPartition = partition;
  }
  return browserQueryClient;
}
