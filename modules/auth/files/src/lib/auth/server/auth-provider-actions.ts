import "server-only";

import { loginAction, logoutAction, refreshSessionAction } from "./actions";

/**
 * Default `AuthProvider` action map for generated login and authenticated layouts.
 * Kept outside the `"use server"` module so only async Server Actions are exported from `actions.ts`.
 */
export const authProviderActions = {
  login: loginAction,
  logout: logoutAction,
  refresh: refreshSessionAction,
} as const;
