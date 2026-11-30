"use client";

import type { ComponentProps } from "react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import { FormField, type FormFieldBaseProps } from "@/components/shared/forms/form-field";
import { Input } from "@/components/ui/input";

type ManagedNumberInputProps =
  | "id"
  | "name"
  | "type"
  | "inputMode"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onBlur"
  | "disabled"
  | "required"
  | "className"
  | "ref"
  | "min"
  | "max"
  | "step"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-required";

export type FormNumberInputProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues,
> = FormFieldBaseProps<TFieldValues, TName, TTransformedValues> &
  Omit<ComponentProps<typeof Input>, ManagedNumberInputProps> & {
    readonly integer?: boolean;
    readonly inputClassName?: string;
  };

// The form value stays the raw text the user typed ("", "-", "1.", "12.50"), and the schema
// (`numberInput()` / `optionalNumberInput()` from `@/lib/forms/validation`) converts it on submit.
// That keeps empty distinct from 0, never produces NaN, and never rewrites an in-progress edit.
// `type="text"` with `inputMode` avoids the native number input's silent coercion and scroll-wheel
// changes while still showing a numeric keyboard on touch devices.
export function FormNumberInput<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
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
  integer = false,
  inputClassName,
  ...inputProps
}: FormNumberInputProps<TFieldValues, TName, TTransformedValues>) {
  return (
    <FormField
      control={control}
      name={name}
      label={label}
      hideLabel={hideLabel}
      description={description}
      required={required}
      disabled={disabled}
      className={className}
      render={({ field, controlProps }) => (
        <Input
          autoComplete="off"
          {...inputProps}
          {...controlProps}
          ref={field.ref}
          type="text"
          inputMode={integer ? "numeric" : "decimal"}
          name={field.name}
          value={typeof field.value === "string" ? field.value : ""}
          onChange={(event) => field.onChange(event.target.value)}
          onBlur={field.onBlur}
          disabled={disabled}
          className={inputClassName}
        />
      )}
    />
  );
}
