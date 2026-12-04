"use client";

import { useContext } from "react";

import { AuthContext, type AuthContextValue } from "@/lib/auth/client/auth-context";
import type { AuthStatus, AuthUser, PublicSession } from "@/lib/auth/types";

export interface UseSessionResult {
  readonly status: AuthStatus;
  readonly session: PublicSession | null;
  readonly user: AuthUser | null;
  readonly isAuthenticated: boolean;
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly revalidateSession: () => Promise<PublicSession | null>;
}

/**
 * Returns the client-safe authentication context provided by `<AuthProvider>`.
 * Contains public user information, status, roles, permissions, and auth lifecycle operations—never tokens.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used within an <AuthProvider>.");
  }
  return context;
}

/** Focused session hook returning the public session state and revalidation trigger. */
export function useSession(): UseSessionResult {
  const { status, session, user, isAuthenticated, isLoading, error, revalidateSession } = useAuth();
  return {
    status,
    session,
    user,
    isAuthenticated,
    isLoading,
    error,
    revalidateSession,
  };
}
