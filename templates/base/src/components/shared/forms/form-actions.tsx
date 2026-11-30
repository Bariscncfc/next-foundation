"use client";

import { Loader2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { useFormContext, useFormState } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export interface FormActionsProps {
  readonly submitLabel?: string;
  readonly pendingLabel?: string;
  /** External pending state, such as `mutation.isPending`, in addition to RHF's `isSubmitting`. */
  readonly pending?: boolean;
  readonly disabled?: boolean;
  /** Secondary actions (Cancel, Reset) rendered before the submit button. */
  readonly children?: ReactNode;
  readonly className?: string;
}

// The submit button is disabled while a submission is in flight, which also blocks implicit
// (Enter key) submission, so a form cannot be submitted twice. Must be rendered inside
// `FormProvider`; only this component re-renders when the submitting state changes.
export function FormActions({
  submitLabel = "Save",
  pendingLabel = "Saving…",
  pending = false,
  disabled = false,
  children,
  className,
}: FormActionsProps) {
  const { control } = useFormContext();
  const { isSubmitting } = useFormState({ control });
  const busy = pending || isSubmitting;

  return (
    <div className={cn("flex flex-wrap items-center justify-end gap-2", className)}>
      {children}
      <Button type="submit" disabled={busy || disabled} aria-busy={busy || undefined}>
        {busy ? <Loader2Icon aria-hidden="true" className="animate-spin" /> : null}
        {busy ? pendingLabel : submitLabel}
      </Button>
    </div>
  );
}
