"use client";

import type { Locale } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import { type Ref, useId, useState } from "react";
import type { Matcher } from "react-day-picker";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import { FormField, type FormFieldBaseProps } from "@/components/shared/forms/form-field";
import { Button } from "@/components/ui/button";
import { LazyCalendar, preloadCalendar } from "@/components/ui/calendar-lazy";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/cn";
import { type DateOnly, formatDateOnly, fromDateOnly, isDateOnly, toDateOnly } from "@/utils/dates";

export interface DateConstraintProps {
  /** Earliest selectable calendar date (inclusive). */
  readonly min?: DateOnly;
  /** Latest selectable calendar date (inclusive). */
  readonly max?: DateOnly;
  readonly isDateDisabled?: (date: DateOnly) => boolean;
}

export function buildDisabledMatchers({
  min,
  max,
  isDateDisabled,
}: DateConstraintProps): Matcher[] {
  const matchers: Matcher[] = [];
  if (min && isDateOnly(min)) matchers.push({ before: fromDateOnly(min) });
  if (max && isDateOnly(max)) matchers.push({ after: fromDateOnly(max) });
  if (isDateDisabled) matchers.push((date: Date) => isDateDisabled(toDateOnly(date)));
  return matchers;
}

export interface FormDatePickerProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues,
>
  extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues>, DateConstraintProps {
  readonly placeholder?: string;
  /** A date-fns format pattern for the trigger label. Defaults to the locale's medium date. */
  readonly displayFormat?: string;
  readonly locale?: Locale;
  readonly clearable?: boolean;
  readonly clearLabel?: string;
}

// The form value is a calendar date string (`YYYY-MM-DD`, or "" when empty), never a `Date`, so a
// picked day cannot shift across time zones on its way to the backend. Convert with
// `@/utils/dates` when an instant is needed.
export function FormDatePicker<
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
  min,
  max,
  isDateDisabled,
  placeholder = "Pick a date",
  displayFormat = "PP",
  locale,
  clearable = false,
  clearLabel = "Clear date",
}: FormDatePickerProps<TFieldValues, TName, TTransformedValues>) {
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
      render={({ field, ids, controlProps }) => (
        <DatePickerControl
          value={isDateOnly(field.value) ? field.value : ""}
          onChange={field.onChange}
          onBlur={field.onBlur}
          triggerRef={field.ref}
          controlId={controlProps.id}
          invalid={controlProps["aria-invalid"]}
          describedBy={controlProps["aria-describedby"]}
          labelId={ids.labelId}
          disabled={disabled}
          disabledMatchers={buildDisabledMatchers({ min, max, isDateDisabled })}
          min={min}
          max={max}
          placeholder={placeholder}
          displayFormat={displayFormat}
          locale={locale}
          clearable={clearable}
          clearLabel={clearLabel}
        />
      )}
    />
  );
}

interface DatePickerControlProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
  readonly triggerRef: Ref<HTMLButtonElement>;
  readonly controlId: string;
  readonly invalid: boolean;
  readonly describedBy: string | undefined;
  readonly labelId: string;
  readonly disabled: boolean | undefined;
  readonly disabledMatchers: Matcher[];
  readonly min: DateOnly | undefined;
  readonly max: DateOnly | undefined;
  readonly placeholder: string;
  readonly displayFormat: string;
  readonly locale: Locale | undefined;
  readonly clearable: boolean;
  readonly clearLabel: string;
}

function DatePickerControl({
  value,
  onChange,
  onBlur,
  triggerRef,
  controlId,
  invalid,
  describedBy,
  labelId,
  disabled,
  disabledMatchers,
  min,
  max,
  placeholder,
  displayFormat,
  locale,
  clearable,
  clearLabel,
}: DatePickerControlProps) {
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const selected = value === "" ? undefined : fromDateOnly(value);

  return (
    <div className="flex items-center gap-1">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) onBlur();
        }}
      >
        <PopoverTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            variant="outline"
            id={controlId}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            aria-labelledby={`${labelId} ${valueId}`}
            disabled={disabled}
            onPointerEnter={preloadCalendar}
            onFocus={preloadCalendar}
            className="w-full justify-start font-normal"
          >
            <CalendarIcon aria-hidden="true" className="text-muted-foreground" />
            <span id={valueId} className={cn(!selected && "text-muted-foreground")}>
              {value === "" ? placeholder : formatDateOnly(value, displayFormat, { locale })}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <LazyCalendar
            mode="single"
            selected={selected}
            defaultMonth={selected ?? (min ? fromDateOnly(min) : undefined)}
            startMonth={min ? fromDateOnly(min) : undefined}
            endMonth={max ? fromDateOnly(max) : undefined}
            disabled={disabledMatchers}
            locale={locale}
            onSelect={(date) => {
              onChange(date ? toDateOnly(date) : "");
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {clearable && value !== "" && !disabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={clearLabel}
          onClick={() => onChange("")}
        >
          <XIcon aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
