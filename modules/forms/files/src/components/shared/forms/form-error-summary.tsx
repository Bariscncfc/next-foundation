"use client";

import { AlertCircleIcon } from "lucide-react";
import { useFormContext, useFormState } from "react-hook-form";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { flattenFormErrors } from "@/lib/forms/field-errors";

export interface FormErrorSummaryProps {
  readonly title?: string;
  /** List field errors as well as form-level (`root.*`) errors. Defaults to true. */
  readonly includeFieldErrors?: boolean;
  readonly className?: string;
}

function isRootError(name: string): boolean {
  return name === "root" || name.startsWith("root.");
}

// Renders after a submit attempt. Field entries move focus to the field; form-level errors (such as
// `root.server` from `applyFieldErrors`) are listed as text. Must be rendered inside `FormProvider`.
export function FormErrorSummary({
  title = "Please review the highlighted fields.",
  includeFieldErrors = true,
  className,
}: FormErrorSummaryProps) {
  const { control, setFocus } = useFormContext();
  const { errors, submitCount } = useFormState({ control });

  const items = flattenFormErrors(errors).filter(
    (item) => includeFieldErrors || isRootError(item.name),
  );
  if (submitCount === 0 || items.length === 0) return null;

  return (
    <Alert variant="destructive" className={className}>
      <AlertCircleIcon aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <ul className="flex list-disc flex-col gap-1 pl-4">
          {items.map((item) => (
            <li key={item.name}>
              {isRootError(item.name) ? (
                item.message
              ) : (
                <button
                  type="button"
                  className="text-left underline underline-offset-4"
                  onClick={() => setFocus(item.name.replace(/\.root$/, ""))}
                >
                  {item.message}
                </button>
              )}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
