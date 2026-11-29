"use client";

import { ReactQueryDevtools } from "@tanstack/react-query-devtools";

/** Loaded only by `QueryProvider` in development. */
export function QueryDevtools() {
  return <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />;
}
