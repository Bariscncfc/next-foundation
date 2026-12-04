"use client";

import type { FieldPathByValue, FieldValues } from "react-hook-form";
import { useController } from "react-hook-form";

import {
  type FormFieldBaseProps,
  type FormOption,
  RequiredIndicator,
  useFormFieldIds,
} from "@/components/shared/forms/form-field";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export interface FormRadioGroupProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues,
  TValue extends string,
> extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues> {
  readonly options: readonly FormOption<TValue>[];
  readonly orientation?: "vertical" | "horizontal";
  readonly onValueChange?: (value: TValue) => void;
}

// A radio group is labelled by a fieldset legend rather than a `<label>`. RHF focuses the checked
// radio (or the first enabled one) when this field has the first validation error.
export function FormRadioGroup<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues = TFieldValues,
  TValue extends string = string,
>({
  control,
  name,
  label,
  hideLabel,
  description,
  required,
  disabled,
  className,
  options,
  orientation = "vertical",
  onValueChange,
}: FormRadioGroupProps<TFieldValues, TName, TTransformedValues, TValue>) {
  const { field, fieldState } = useController({ control, name });
  const ids = useFormFieldIds({ fieldState, hasDescription: Boolean(description), required });
  const value = typeof field.value === "string" ? field.value : "";
  const focusTarget =
    options.find((option) => option.value === value && !option.disabled) ??
    options.find((option) => !option.disabled);

  return (
    <FieldSet
      data-invalid={fieldState.invalid || undefined}
      disabled={disabled}
      className={className}
    >
      <FieldLegend id={ids.labelId} variant="label" className={hideLabel ? "sr-only" : undefined}>
        {label}
        {required ? <RequiredIndicator /> : null}
      </FieldLegend>
      {description ? (
        <FieldDescription id={ids.descriptionId}>{description}</FieldDescription>
      ) : null}
      <RadioGroup
        aria-labelledby={ids.labelId}
        aria-invalid={ids.controlProps["aria-invalid"]}
        aria-describedby={ids.controlProps["aria-describedby"]}
        aria-required={ids.controlProps["aria-required"]}
        name={field.name}
        value={value}
        onValueChange={(next) => {
          const option = options.find((candidate) => candidate.value === next);
          if (!option) return;
          field.onChange(option.value);
          onValueChange?.(option.value);
        }}
        onBlur={field.onBlur}
        disabled={disabled}
        orientation={orientation}
        className={orientation === "horizontal" ? "flex flex-wrap gap-4" : undefined}
      >
        {options.map((option) => {
          const itemId = `${ids.id}-${option.value}`;
          return (
            <Field
              key={option.value}
              orientation="horizontal"
              data-disabled={option.disabled || disabled || undefined}
            >
              <RadioGroupItem
                id={itemId}
                ref={option === focusTarget ? field.ref : undefined}
                value={option.value}
                disabled={option.disabled}
              />
              <FieldLabel htmlFor={itemId} className="font-normal">
                {option.label}
              </FieldLabel>
            </Field>
          );
        })}
      </RadioGroup>
      <FieldError id={ids.errorId}>{ids.errorMessage}</FieldError>
    </FieldSet>
  );
}
