"use client";

import type { Locale } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import { type Ref, useId, useState } from "react";
import type { Matcher } from "react-day-picker";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import {
  buildDisabledMatchers,
  type DateConstraintProps,
} from "@/components/shared/forms/form-date-picker";
import { FormField, type FormFieldBaseProps } from "@/components/shared/forms/form-field";
import { Button } from "@/components/ui/button";
import { LazyCalendar, preloadCalendar } from "@/components/ui/calendar-lazy";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/cn";
import { type DateOnly, formatDateOnly, fromDateOnly, isDateOnly, toDateOnly } from "@/utils/dates";

/**
 * Form value for a date range; pair it with `dateRangeInput()` or `requiredDateRangeInput()` from
 * `@/lib/forms/validation`.
 */
export interface DateRangeValue {
  /** `YYYY-MM-DD`, or "" when not chosen. */
  from: string;
  /** `YYYY-MM-DD`, or "" when not chosen. */
  to: string;
}

export function emptyDateRange(): DateRangeValue {
  return { from: "", to: "" };
}

function readRange(value: unknown): DateRangeValue {
  if (typeof value !== "object" || value === null) return emptyDateRange();
  const from = "from" in value && isDateOnly(value.from) ? value.from : "";
  const to = "to" in value && isDateOnly(value.to) ? value.to : "";
  return { from, to };
}

export interface FormDateRangePickerProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, DateRangeValue | undefined>,
  TTransformedValues,
>
  extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues>, DateConstraintProps {
  readonly placeholder?: string;
  readonly displayFormat?: string;
  readonly locale?: Locale;
  readonly numberOfMonths?: number;
  readonly clearable?: boolean;
  readonly clearLabel?: string;
}

export function FormDateRangePicker<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, DateRangeValue | undefined>,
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
  placeholder = "Pick a date range",
  displayFormat = "PP",
  locale,
  numberOfMonths = 2,
  clearable = false,
  clearLabel = "Clear dates",
}: FormDateRangePickerProps<TFieldValues, TName, TTransformedValues>) {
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
        <DateRangeControl
          value={readRange(field.value)}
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
          numberOfMonths={numberOfMonths}
          clearable={clearable}
          clearLabel={clearLabel}
        />
      )}
    />
  );
}

interface DateRangeControlProps {
  readonly value: DateRangeValue;
  readonly onChange: (value: DateRangeValue) => void;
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
  readonly numberOfMonths: number;
  readonly clearable: boolean;
  readonly clearLabel: string;
}

function DateRangeControl({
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
  numberOfMonths,
  clearable,
  clearLabel,
}: DateRangeControlProps) {
  const [open, setOpen] = useState(false);
  const valueId = useId();
  const from = value.from === "" ? undefined : fromDateOnly(value.from);
  const to = value.to === "" ? undefined : fromDateOnly(value.to);
  const isEmpty = value.from === "" && value.to === "";
  const format = (date: string) =>
    date === "" ? "…" : formatDateOnly(date, displayFormat, { locale });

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
            <span id={valueId} className={cn(isEmpty && "text-muted-foreground")}>
              {isEmpty ? placeholder : `${format(value.from)} – ${format(value.to)}`}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <LazyCalendar
            mode="range"
            selected={from ? { from, to } : undefined}
            defaultMonth={from ?? (min ? fromDateOnly(min) : undefined)}
            startMonth={min ? fromDateOnly(min) : undefined}
            endMonth={max ? fromDateOnly(max) : undefined}
            numberOfMonths={numberOfMonths}
            disabled={disabledMatchers}
            locale={locale}
            onSelect={(range) =>
              onChange({
                from: range?.from ? toDateOnly(range.from) : "",
                to: range?.to ? toDateOnly(range.to) : "",
              })
            }
          />
        </PopoverContent>
      </Popover>
      {clearable && !isEmpty && !disabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={clearLabel}
          onClick={() => onChange(emptyDateRange())}
        >
          <XIcon aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
