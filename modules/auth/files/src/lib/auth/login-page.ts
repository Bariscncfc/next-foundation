import { redirect } from "next/navigation";

import { sanitizeRedirectPath } from "./redirects";
import type { PublicSession } from "./types";

/**
 * Shared helpers for generated `/login` pages (locale and non-locale variants).
 * Kept free of `server-only` so page modules can import without dragging Node crypto.
 */

export function readReturnToParam(
  searchParams: Record<string, string | string[] | undefined>,
): string | undefined {
  const value = searchParams.returnTo;
  return typeof value === "string" ? value : undefined;
}

/** Redirects authenticated visitors away from guest-only login routes. */
export function redirectAuthenticatedGuest(options: {
  readonly session: PublicSession | null;
  readonly returnTo?: string | null;
  readonly authenticatedRedirect?: string;
  readonly loginPath?: string;
}): void {
  if (options.session === null) return;
  const destination = sanitizeRedirectPath(options.returnTo, {
    fallback: options.authenticatedRedirect ?? "/",
    disallowedPaths: options.loginPath === undefined ? [] : [options.loginPath],
  });
  redirect(destination);
}
