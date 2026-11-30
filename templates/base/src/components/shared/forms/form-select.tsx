"use client";

import { XIcon } from "lucide-react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import {
  FormField,
  type FormFieldBaseProps,
  type FormOption,
} from "@/components/shared/forms/form-field";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface FormSelectProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues,
  TValue extends string,
> extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues> {
  readonly options: readonly FormOption<TValue>[];
  readonly placeholder?: string;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  readonly emptyLabel?: string;
  readonly clearable?: boolean;
  readonly clearLabel?: string;
  readonly onValueChange?: (value: TValue | "") => void;
}

// The empty selection is the empty string, so "nothing chosen" never collides with a real option.
// Options are supplied by the caller (static, or loaded by the feature through TanStack Query);
// this component never fetches.
export function FormSelect<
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
  placeholder = "Select an option",
  loading = false,
  loadingLabel = "Loading options…",
  emptyLabel = "No options available",
  clearable = false,
  clearLabel = "Clear selection",
  onValueChange,
}: FormSelectProps<TFieldValues, TName, TTransformedValues, TValue>) {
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
      render={({ field, controlProps }) => {
        const value = typeof field.value === "string" ? field.value : "";
        const change = (next: string) => {
          const option = options.find((candidate) => candidate.value === next);
          const typed: TValue | "" = option ? option.value : "";
          field.onChange(typed);
          onValueChange?.(typed);
        };

        return (
          <div className="flex items-center gap-1">
            <Select
              value={value}
              onValueChange={change}
              disabled={disabled || loading}
              onOpenChange={(open) => {
                if (!open) field.onBlur();
              }}
            >
              <SelectTrigger
                {...controlProps}
                ref={field.ref}
                aria-busy={loading || undefined}
                className="w-full"
              >
                <SelectValue placeholder={loading ? loadingLabel : placeholder} />
              </SelectTrigger>
              <SelectContent position="popper">
                {options.length === 0 ? (
                  <p className="px-2 py-1.5 text-sm text-muted-foreground">{emptyLabel}</p>
                ) : (
                  options.map((option) => (
                    <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
                      {option.label}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            {clearable && value !== "" && !disabled ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={clearLabel}
                onClick={() => change("")}
              >
                <XIcon aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        );
      }}
    />
  );
}
