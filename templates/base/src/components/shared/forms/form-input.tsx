"use client";

import type { ComponentProps } from "react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import { FormField, type FormFieldBaseProps } from "@/components/shared/forms/form-field";
import { Input } from "@/components/ui/input";

type ManagedInputProps =
  | "id"
  | "name"
  | "value"
  | "defaultValue"
  | "onChange"
  | "onBlur"
  | "disabled"
  | "required"
  | "className"
  | "ref"
  | "aria-invalid"
  | "aria-describedby"
  | "aria-required";

export type FormInputProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues,
> = FormFieldBaseProps<TFieldValues, TName, TTransformedValues> &
  Omit<ComponentProps<typeof Input>, ManagedInputProps> & {
    readonly inputClassName?: string;
  };

export function FormInput<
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
  inputClassName,
  ...inputProps
}: FormInputProps<TFieldValues, TName, TTransformedValues>) {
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
          {...inputProps}
          {...controlProps}
          ref={field.ref}
          name={field.name}
          value={typeof field.value === "string" ? field.value : ""}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled}
          className={inputClassName}
        />
      )}
    />
  );
}
