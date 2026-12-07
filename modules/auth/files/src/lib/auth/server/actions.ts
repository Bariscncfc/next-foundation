"use server";

import "server-only";

import type { LoginOperationResult, LogoutOperationResult } from "../contracts";
import { isAuthenticationError } from "../errors";
import type { LoginInput, PublicSession } from "../types";
import {
  loginWithCredentials,
  logoutSession,
  refreshCurrentSession,
} from "./session";

export interface LoginActionInput extends LoginInput {
  readonly returnTo?: string;
}

export interface LogoutActionInput {
  readonly redirectTo?: string;
}

/**
 * Server Action entry points for credential login, logout, and session refresh.
 * Wire these into `AuthProvider` via `actions` so Client Components never touch cookies or tokens.
 */
export async function loginAction(input: LoginActionInput): Promise<LoginOperationResult> {
  const { returnTo, ...credentials } = input;
  return loginWithCredentials(credentials, { returnTo });
}

export async function logoutAction(
  options: LogoutActionInput = {},
): Promise<LogoutOperationResult> {
  return logoutSession({ redirectTo: options.redirectTo });
}

export async function refreshSessionAction(): Promise<PublicSession | null> {
  try {
    return await refreshCurrentSession();
  } catch (error) {
    if (isAuthenticationError(error)) {
      return null;
    }
    throw error;
  }
}
