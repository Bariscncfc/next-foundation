"use client";

import type { ReactNode } from "react";

import { useAuth } from "@/hooks/use-auth";

export interface GuestGuardProps {
  readonly children: ReactNode;
  /** Rendered when the visitor is already authenticated. Default `null`. */
  readonly fallback?: ReactNode;
  /** Rendered while authentication status is unresolved (`"loading"`). Default `null` (prevents flashing guest UI). */
  readonly loadingFallback?: ReactNode;
}

/**
 * Presentational client guard that renders `children` only for unauthenticated visitors.
 *
 * UX behavior only: enforce guest-only route redirects on the server (`protectGuestRoute`).
 */
export function GuestGuard({ children, fallback = null, loadingFallback = null }: GuestGuardProps) {
  const { status } = useAuth();

  if (status === "loading") {
    return <>{loadingFallback}</>;
  }

  if (status === "authenticated") {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
