"use client";

import type { ReactNode } from "react";

import { clearAuthShowcaseStores } from "@/features/auth-showcase";
import type { PublicSession } from "@/lib/auth/types";
import { AuthProvider } from "@/providers/auth-provider";

const AUTH_ENDPOINTS = {
  session: "/api/playground/auth-session",
  login: "/api/playground/auth-session/login",
  logout: "/api/playground/auth-session/logout",
  refresh: "/api/playground/auth-session/refresh",
} as const;

const RESET_STORES = [clearAuthShowcaseStores] as const;

export function AuthShowcaseProvider({
  children,
  initialSession,
  initialError,
  needsInitialRefresh,
}: {
  readonly children: ReactNode;
  readonly initialSession: PublicSession | null;
  readonly initialError?: string | null;
  readonly needsInitialRefresh?: boolean;
}) {
  return (
    <AuthProvider
      initialSession={initialSession}
      initialError={initialError}
      needsInitialRefresh={needsInitialRefresh}
      endpoints={AUTH_ENDPOINTS}
      resetStores={RESET_STORES}
      navigateOnAuthChange
    >
      {children}
    </AuthProvider>
  );
}
