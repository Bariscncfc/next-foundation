import type { ReactNode } from "react";

export interface AppProvidersProps {
  readonly children: ReactNode;
  /** Active locale when the i18n module is composed in. */
  readonly locale?: string;
  /** CSP nonce when `CSP_MODE=nonce`. */
  readonly nonce?: string;
}

/**
 * Pass-through app provider shell. The composition engine overwrites this file with Theme, Query,
 * Tooltip, Toaster, Web Vitals, Auth, and other selected provider integrations.
 */
export function AppProviders({ children }: AppProvidersProps) {
  return children;
}
