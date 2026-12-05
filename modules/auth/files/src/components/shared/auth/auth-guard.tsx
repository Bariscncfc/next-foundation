"use client";

import type { ReactNode } from "react";

import { useAuth } from "@/hooks/use-auth";

export interface AuthGuardProps {
  readonly children: ReactNode;
  /** Rendered when the visitor is unauthenticated. Default `null`. */
  readonly fallback?: ReactNode;
  /** Rendered while authentication status is unresolved (`"loading"`). */
  readonly loadingFallback?: ReactNode;
  /** Rendered on a temporary session retrieval outage (`"error"`). */
  readonly errorFallback?: ReactNode;
  /** Text of the default loading and error states. */
  readonly labels?: {
    readonly loading?: string;
    readonly errorTitle?: string;
    readonly errorDescription?: string;
    readonly retry?: string;
  };
}

/**
 * Presentational client guard that renders `children` only after authentication succeeds.
 *
 * Restricted UI is never flashed during `"loading"`, `"unauthenticated"`, or `"error"` states.
 * UX behavior only: authoritative protection MUST run on the server (`requireSession`).
 *
 * Default loading/error UI is inline so layouts feedback components are not required.
 */
export function AuthGuard({
  children,
  fallback = null,
  loadingFallback,
  errorFallback,
  labels = {},
}: AuthGuardProps) {
  const { status, error, revalidateSession } = useAuth();

  if (status === "loading") {
    return loadingFallback === undefined ? (
      <div role="status" aria-live="polite">
        {labels.loading ?? "Checking session…"}
      </div>
    ) : (
      <>{loadingFallback}</>
    );
  }

  if (status === "error") {
    return errorFallback === undefined ? (
      <div role="alert">
        <p>{labels.errorTitle ?? "Unable to verify session"}</p>
        <p>
          {error ??
            labels.errorDescription ??
            "The authentication service is temporarily unavailable."}
        </p>
        <button type="button" onClick={() => void revalidateSession()}>
          {labels.retry ?? "Retry"}
        </button>
      </div>
    ) : (
      <>{errorFallback}</>
    );
  }

  if (status !== "authenticated") {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
