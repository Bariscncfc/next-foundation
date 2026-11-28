"use client";

import { Loader2Icon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Extra content between the description and the buttons. */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Confirm button text while pending. Defaults to `confirmLabel`. */
  pendingLabel?: string;
  variant?: "default" | "destructive";
  /**
   * Runs the confirmed action. While a returned promise is pending, the confirm button is disabled
   * and repeated confirmations are ignored. When it resolves, the dialog closes (see
   * `closeOnSuccess`). When it rejects, the dialog stays open and the error goes to `onError`, or
   * is re-thrown (an unhandled rejection) when `onError` is omitted.
   */
  onConfirm: () => void | Promise<void>;
  /** Handles a rejected `onConfirm`, for example by showing an inline message or a toast. */
  onError?: (error: unknown) => void;
  /** Called when the user dismisses the dialog (Cancel button or Escape), not after confirming. */
  onCancel?: () => void;
  /** External pending state, for actions tracked by `useTransition` or `useActionState`. */
  pending?: boolean;
  /** Close after `onConfirm` resolves. Disable it when the caller closes the dialog itself. */
  closeOnSuccess?: boolean;
  /** Allow Cancel and Escape while the action is pending. The action is not aborted. */
  allowCancelWhilePending?: boolean;
};

/**
 * Controlled confirmation dialog built on Alert Dialog. Focus moves to Cancel when it opens, is
 * trapped inside, and returns to the previously focused element when it closes.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  pendingLabel,
  variant = "default",
  onConfirm,
  onError,
  onCancel,
  pending = false,
  closeOnSuccess = true,
  allowCancelWhilePending = false,
}: ConfirmDialogProps) {
  // The ref blocks a second confirmation before the state update below re-renders the button.
  const runningRef = useRef(false);
  // Radix only restores focus to an AlertDialog.Trigger; a controlled dialog has none.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [running, setRunning] = useState(false);
  const isPending = running || pending;
  const cancelBlocked = isPending && !allowCancelWhilePending;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (cancelBlocked) return;
      onCancel?.();
    }
    onOpenChange(nextOpen);
  };

  const confirm = async () => {
    if (runningRef.current || pending) return;
    runningRef.current = true;
    setRunning(true);
    try {
      await onConfirm();
      if (closeOnSuccess) onOpenChange(false);
    } catch (error) {
      if (!onError) throw error;
      onError(error);
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        aria-busy={isPending}
        onOpenAutoFocus={() => {
          returnFocusRef.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          {/* aria-disabled instead of disabled keeps focus on the button while pending. */}
          <AlertDialogCancel
            aria-disabled={cancelBlocked || undefined}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            {cancelLabel}
          </AlertDialogCancel>
          <Button
            type="button"
            variant={variant}
            aria-disabled={isPending || undefined}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={() => void confirm()}
          >
            {isPending ? (
              <Loader2Icon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
            ) : null}
            {isPending ? (pendingLabel ?? confirmLabel) : confirmLabel}
          </Button>
        </AlertDialogFooter>
        <span role="status" className="sr-only">
          {isPending ? (pendingLabel ?? `${confirmLabel}…`) : ""}
        </span>
      </AlertDialogContent>
    </AlertDialog>
  );
}
