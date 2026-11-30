"use client";

import { type ReactNode, useId } from "react";
import {
  type Control,
  type ControllerFieldState,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
  useController,
} from "react-hook-form";

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { firstErrorMessage } from "@/lib/forms/field-errors";

export interface FormOption<TValue extends string = string> {
  readonly value: TValue;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
}

export interface FormControlProps {
  readonly id: string;
  readonly "aria-invalid": boolean;
  readonly "aria-describedby": string | undefined;
  readonly "aria-required": true | undefined;
}

export interface FormFieldIds {
  readonly id: string;
  readonly labelId: string;
  readonly descriptionId: string | undefined;
  readonly errorId: string | undefined;
  readonly errorMessage: string | undefined;
  readonly controlProps: FormControlProps;
}

export function useFormFieldIds({
  fieldState,
  hasDescription,
  required,
}: {
  readonly fieldState: ControllerFieldState;
  readonly hasDescription: boolean;
  readonly required: boolean | undefined;
}): FormFieldIds {
  const id = useId();
  const errorMessage = firstErrorMessage(fieldState.error);
  const descriptionId = hasDescription ? `${id}-description` : undefined;
  const errorId = errorMessage ? `${id}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ");

  return {
    id,
    labelId: `${id}-label`,
    descriptionId,
    errorId,
    errorMessage,
    controlProps: {
      id,
      "aria-invalid": fieldState.invalid,
      "aria-describedby": describedBy === "" ? undefined : describedBy,
      "aria-required": required ? true : undefined,
    },
  };
}

export function RequiredIndicator() {
  return (
    <span aria-hidden="true" className="text-destructive">
      *
    </span>
  );
}

export interface FormFieldBaseProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
  TTransformedValues,
> {
  readonly control: Control<TFieldValues, unknown, TTransformedValues>;
  readonly name: TName;
  readonly label: ReactNode;
  readonly hideLabel?: boolean;
  readonly description?: ReactNode;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
}

export interface FormFieldRenderProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> {
  readonly field: ControllerRenderProps<TFieldValues, TName>;
  readonly fieldState: ControllerFieldState;
  readonly ids: FormFieldIds;
  readonly controlProps: FormControlProps;
}

export interface FormFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
  TTransformedValues,
> extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues> {
  readonly layout?: "stacked" | "inline";
  readonly render: (props: FormFieldRenderProps<TFieldValues, TName>) => ReactNode;
}

// Each field subscribes to its own state through `useController`, so typing in one field does not
// re-render the rest of the form. `disabled` is applied to the DOM control only: RHF's
// controller-level `disabled` also drops the value from the submitted data.
export function FormField<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
>({
  control,
  name,
  label,
  hideLabel,
  description,
  required,
  disabled,
  className,
  layout = "stacked",
  render,
}: FormFieldProps<TFieldValues, TName, TTransformedValues>) {
  const { field, fieldState } = useController({ control, name });
  const ids = useFormFieldIds({ fieldState, hasDescription: Boolean(description), required });

  const labelNode = (
    <FieldLabel id={ids.labelId} htmlFor={ids.id} className={hideLabel ? "sr-only" : undefined}>
      {label}
      {required ? <RequiredIndicator /> : null}
    </FieldLabel>
  );
  const descriptionNode = description ? (
    <FieldDescription id={ids.descriptionId}>{description}</FieldDescription>
  ) : null;
  const errorNode = <FieldError id={ids.errorId}>{ids.errorMessage}</FieldError>;
  const controlNode = render({ field, fieldState, ids, controlProps: ids.controlProps });

  if (layout === "inline") {
    return (
      <Field
        orientation="horizontal"
        data-invalid={fieldState.invalid || undefined}
        data-disabled={disabled || undefined}
        className={className}
      >
        {controlNode}
        <FieldContent>
          {labelNode}
          {descriptionNode}
          {errorNode}
        </FieldContent>
      </Field>
    );
  }

  return (
    <Field
      data-invalid={fieldState.invalid || undefined}
      data-disabled={disabled || undefined}
      className={className}
    >
      {labelNode}
      {controlNode}
      {descriptionNode}
      {errorNode}
    </Field>
  );
}
