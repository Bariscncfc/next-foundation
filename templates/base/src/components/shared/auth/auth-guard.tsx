"use client";

import type { ReactNode } from "react";

import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { useAuth } from "@/hooks/use-auth";

export interface AuthGuardProps {
  readonly children: ReactNode;
  /** Rendered when the visitor is unauthenticated. Default `null`. */
  readonly fallback?: ReactNode;
  /** Rendered while authentication status is unresolved (`"loading"`). Defaults to `<LoadingState />`. */
  readonly loadingFallback?: ReactNode;
  /** Rendered on a temporary session retrieval outage (`"error"`). */
  readonly errorFallback?: ReactNode;
}

/**
 * Presentational client guard that renders `children` only after authentication succeeds.
 *
 * Restricted UI is never flashed during `"loading"`, `"unauthenticated"`, or `"error"` states.
 * UX behavior only: authoritative protection MUST run on the server (`requireSession`).
 */
export function AuthGuard({
  children,
  fallback = null,
  loadingFallback,
  errorFallback,
}: AuthGuardProps) {
  const { status, error, revalidateSession } = useAuth();

  if (status === "loading") {
    return loadingFallback === undefined ? (
      <LoadingState label="Checking session…" />
    ) : (
      <>{loadingFallback}</>
    );
  }

  if (status === "error") {
    return errorFallback === undefined ? (
      <ErrorState
        title="Unable to verify session"
        description={error ?? "The authentication service is temporarily unavailable."}
        onRetry={() => void revalidateSession()}
      />
    ) : (
      <>{errorFallback}</>
    );
  }

  if (status !== "authenticated") {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
