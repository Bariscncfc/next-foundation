"use client";

import type { FieldPathByValue, FieldValues } from "react-hook-form";

import { FormField, type FormFieldBaseProps } from "@/components/shared/forms/form-field";
import { Switch } from "@/components/ui/switch";

export type FormSwitchProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, boolean | undefined>,
  TTransformedValues,
> = Omit<FormFieldBaseProps<TFieldValues, TName, TTransformedValues>, "required">;

// A switch is an immediate on/off setting, so it has no required state (`aria-required` is not
// valid on `role="switch"`). Use `FormCheckbox` for "must be accepted" fields.
export function FormSwitch<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, boolean | undefined>,
  TTransformedValues = TFieldValues,
>({ disabled, ...props }: FormSwitchProps<TFieldValues, TName, TTransformedValues>) {
  return (
    <FormField
      {...props}
      disabled={disabled}
      layout="inline"
      render={({ field, controlProps }) => (
        <Switch
          id={controlProps.id}
          aria-invalid={controlProps["aria-invalid"]}
          aria-describedby={controlProps["aria-describedby"]}
          ref={field.ref}
          name={field.name}
          checked={field.value === true}
          onCheckedChange={(checked) => field.onChange(checked)}
          onBlur={field.onBlur}
          disabled={disabled}
        />
      )}
    />
  );
}
