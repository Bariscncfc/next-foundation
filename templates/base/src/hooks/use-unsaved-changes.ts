"use client";

import { useCallback, useEffect, useState } from "react";

import { createBeforeUnloadGuard } from "@/lib/forms/submission";

export interface UseUnsavedChangesOptions {
  /** Turn the protection off, for example while a successful submit is navigating away. */
  readonly enabled?: boolean;
}

export interface UnsavedChangesDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
}

export interface UnsavedChanges {
  /**
   * Runs `proceed` immediately when there is nothing to lose; otherwise opens the confirmation
   * dialog and runs it only after the user confirms. Wrap controlled navigation with it (a Cancel
   * button, `router.push`, closing a sheet).
   */
  readonly confirmNavigation: (proceed: () => void) => void;
  /** Spread onto the shared `ConfirmDialog`. */
  readonly dialogProps: UnsavedChangesDialogProps;
}

/**
 * Protects unsaved form changes.
 *
 * - Reloads, tab closes, and cross-document navigation get the browser's native `beforeunload`
 *   prompt, registered only while `isDirty` is true.
 * - Controlled in-app navigation goes through `confirmNavigation` and a `ConfirmDialog`.
 * - `<Link>` clicks and the browser Back/Forward buttons inside the App Router are not intercepted:
 *   Next.js has no public navigation-blocking API, and this hook does not patch the router or the
 *   History API. Route important exits through `confirmNavigation` instead.
 */
export function useUnsavedChanges(
  isDirty: boolean,
  { enabled = true }: UseUnsavedChangesOptions = {},
): UnsavedChanges {
  const active = isDirty && enabled;
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!active) return;
    const guard = createBeforeUnloadGuard(window);
    guard.enable();
    return () => guard.disable();
  }, [active]);

  const confirmNavigation = useCallback(
    (proceed: () => void) => {
      if (!active) {
        proceed();
        return;
      }
      setPendingNavigation(() => proceed);
    },
    [active],
  );

  return {
    confirmNavigation,
    dialogProps: {
      open: pendingNavigation !== null,
      onOpenChange: (open) => {
        if (!open) setPendingNavigation(null);
      },
      onConfirm: () => {
        const proceed = pendingNavigation;
        setPendingNavigation(null);
        proceed?.();
      },
    },
  };
}
