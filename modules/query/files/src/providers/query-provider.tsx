"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, type ReactNode, Suspense } from "react";

import { getQueryClient } from "@/lib/query/query-client";

// The condition is replaced at build time, so production builds contain neither the devtools chunk
// nor an import of it.
const QueryDevtools =
  process.env.NODE_ENV === "development"
    ? lazy(() => import("./query-devtools").then((module) => ({ default: module.QueryDevtools })))
    : null;

/**
 * One QueryClient for the whole tree. `getQueryClient()` returns a new client for every server
 * render and a single stable client per `cachePartition` in the browser, so a Suspense re-render
 * never recreates the cache and a locale switch never shows data cached for another locale.
 * Server Components passed as `children` stay on the server.
 */
export function QueryProvider({
  children,
  cachePartition,
}: {
  children: ReactNode;
  /** Data cached under one value is never visible under another; the root layout passes the locale. */
  cachePartition?: string;
}) {
  return (
    <QueryClientProvider client={getQueryClient(cachePartition)}>
      {children}
      {QueryDevtools ? (
        <Suspense fallback={null}>
          <QueryDevtools />
        </Suspense>
      ) : null}
    </QueryClientProvider>
  );
}
