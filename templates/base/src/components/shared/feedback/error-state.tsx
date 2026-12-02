import { CircleAlertIcon } from "lucide-react";

import { EmptyState, type EmptyStateProps } from "@/components/shared/feedback/empty-state";
import { Button } from "@/components/ui/button";

type ErrorStateProps = Omit<EmptyStateProps, "title"> & {
  title?: EmptyStateProps["title"];
  /**
   * Support reference such as Next.js `error.digest`. Never pass `error.message` or a stack trace:
   * they can contain internal details.
   */
  reference?: string;
  /**
   * Renders a retry button. A callback can only be passed from a Client Component (for example an
   * `error.tsx` boundary); in a Server Component, pass a link or form through `action` instead.
   */
  onRetry?: () => void;
  retryLabel?: string;
  /** Text before the reference. */
  referenceLabel?: string;
};

/** Generic, safe error message announced to assistive technology (`role="alert"`). */
export function ErrorState({
  title = "Something went wrong",
  description = "An unexpected error occurred. Please try again.",
  reference,
  onRetry,
  retryLabel = "Try again",
  referenceLabel = "Reference:",
  action,
  icon = <CircleAlertIcon className="text-destructive" />,
  ...props
}: ErrorStateProps) {
  return (
    <EmptyState
      role="alert"
      icon={icon}
      title={title}
      description={
        <>
          {description}
          {reference ? (
            <span className="mt-2 block text-xs">
              {referenceLabel} <code className="font-mono">{reference}</code>
            </span>
          ) : null}
        </>
      }
      action={
        onRetry || action ? (
          <>
            {onRetry ? (
              <Button type="button" onClick={onRetry}>
                {retryLabel}
              </Button>
            ) : null}
            {action}
          </>
        ) : undefined
      }
      {...props}
    />
  );
}
