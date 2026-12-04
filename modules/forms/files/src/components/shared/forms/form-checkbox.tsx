"use client";

import type { FieldPathByValue, FieldValues } from "react-hook-form";

import { FormField, type FormFieldBaseProps } from "@/components/shared/forms/form-field";
import { Checkbox } from "@/components/ui/checkbox";

export type FormCheckboxProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, boolean | undefined>,
  TTransformedValues,
> = FormFieldBaseProps<TFieldValues, TName, TTransformedValues>;

export function FormCheckbox<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, boolean | undefined>,
  TTransformedValues = TFieldValues,
>({ disabled, ...props }: FormCheckboxProps<TFieldValues, TName, TTransformedValues>) {
  return (
    <FormField
      {...props}
      disabled={disabled}
      layout="inline"
      render={({ field, controlProps }) => (
        <Checkbox
          {...controlProps}
          ref={field.ref}
          name={field.name}
          checked={field.value === true}
          onCheckedChange={(checked) => field.onChange(checked === true)}
          onBlur={field.onBlur}
          disabled={disabled}
        />
      )}
    />
  );
}
