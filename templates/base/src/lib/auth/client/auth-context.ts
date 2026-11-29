// Client-safe authentication React Context contract.
//
// Placed in `src/lib/auth/client/` so both `src/providers/auth-provider.tsx` (`providers` layer)
// and `src/hooks/use-auth.ts` (`hooks` layer) can reference it while obeying unidirectional
// architectural boundaries (`providers` -> `lib` and `hooks` -> `lib`).
//
// Invariant: only `PublicSession` and `AuthUser` live here—never access tokens, refresh tokens,
// or private server credentials.
import { createContext } from "react";

import type { LoginOperationResult, LogoutOperationResult } from "../contracts";
import type { AuthStatus, AuthUser, LoginInput, Permission, PublicSession, Role } from "../types";

export interface ClientLoginRequest extends LoginInput {
  readonly returnTo?: string;
}

export interface ClientLogoutOptions {
  readonly redirectTo?: string;
}

export interface AuthContextValue {
  readonly status: AuthStatus;
  readonly session: PublicSession | null;
  readonly user: AuthUser | null;
  readonly roles: readonly Role[];
  readonly permissions: readonly Permission[];
  readonly isAuthenticated: boolean;
  readonly isLoading: boolean;
  /** User-safe error message when `status === "error"` (temporary session retrieval outage). */
  readonly error: string | null;
  readonly login: (input: ClientLoginRequest) => Promise<LoginOperationResult>;
  readonly logout: (options?: ClientLogoutOptions) => Promise<LogoutOperationResult>;
  readonly refreshSession: () => Promise<PublicSession | null>;
  readonly revalidateSession: () => Promise<PublicSession | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
