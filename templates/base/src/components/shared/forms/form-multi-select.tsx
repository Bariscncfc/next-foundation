"use client";

import { ChevronsUpDownIcon } from "lucide-react";
import { type Ref, useId, useState } from "react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import {
  type FormControlProps,
  FormField,
  type FormFieldBaseProps,
  type FormOption,
} from "@/components/shared/forms/form-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/cn";

export interface FormMultiSelectProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string[] | undefined>,
  TTransformedValues,
  TValue extends string,
> extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues> {
  readonly options: readonly FormOption<TValue>[];
  readonly placeholder?: string;
  readonly searchable?: boolean;
  readonly searchLabel?: string;
  readonly emptyLabel?: string;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  readonly clearLabel?: string;
  readonly maxBadges?: number;
  readonly onValueChange?: (values: string[]) => void;
}

// Selected values are kept in option order so the submitted array is deterministic. Values that
// are not among the current options (for example while async options load) are preserved rather
// than silently dropped.
export function FormMultiSelect<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string[] | undefined>,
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
  onValueChange,
  ...multiSelectProps
}: FormMultiSelectProps<TFieldValues, TName, TTransformedValues, TValue>) {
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
        <MultiSelectControl
          {...multiSelectProps}
          values={readStringArray(field.value)}
          onValuesChange={(next) => {
            field.onChange(next);
            onValueChange?.(next);
          }}
          onBlur={field.onBlur}
          triggerRef={field.ref}
          controlProps={controlProps}
          labelId={ids.labelId}
          disabled={disabled}
        />
      )}
    />
  );
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item: unknown): item is string => typeof item === "string");
}

interface MultiSelectControlProps<TValue extends string> extends Pick<
  FormMultiSelectProps<FieldValues, string, FieldValues, TValue>,
  | "options"
  | "placeholder"
  | "searchable"
  | "searchLabel"
  | "emptyLabel"
  | "loading"
  | "loadingLabel"
  | "clearLabel"
  | "maxBadges"
> {
  readonly values: readonly string[];
  readonly onValuesChange: (values: string[]) => void;
  readonly onBlur: () => void;
  readonly triggerRef: Ref<HTMLButtonElement>;
  readonly controlProps: FormControlProps;
  readonly labelId: string;
  readonly disabled: boolean | undefined;
}

function MultiSelectControl<TValue extends string>({
  values,
  onValuesChange,
  onBlur,
  triggerRef,
  controlProps,
  labelId,
  disabled,
  options,
  placeholder = "Select options",
  searchable = false,
  searchLabel = "Filter options",
  emptyLabel = "No options available",
  loading = false,
  loadingLabel = "Loading options…",
  clearLabel = "Clear selection",
  maxBadges = 2,
}: MultiSelectControlProps<TValue>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const valueId = useId();
  const groupId = useId();

  const selected = new Set(values);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visible = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(normalizedQuery),
  );
  const selectedLabels = values.map(
    (value) => options.find((option) => option.value === value)?.label ?? value,
  );

  const toggle = (value: TValue, checked: boolean) => {
    const next = new Set(values);
    if (checked) next.add(value);
    else next.delete(value);
    const known = options.filter((option) => next.has(option.value)).map((option) => option.value);
    const unknown = values.filter(
      (item) => next.has(item) && !options.some((option) => option.value === item),
    );
    onValuesChange([...known, ...unknown]);
  };

  const status = loading ? loadingLabel : visible.length === 0 ? emptyLabel : "";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          onBlur();
          setQuery("");
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          id={controlProps.id}
          aria-invalid={controlProps["aria-invalid"]}
          aria-describedby={controlProps["aria-describedby"]}
          aria-labelledby={`${labelId} ${valueId}`}
          disabled={disabled}
          className="h-auto min-h-9 w-full justify-between font-normal"
        >
          <span id={valueId} className="flex flex-wrap items-center gap-1">
            {selectedLabels.length === 0 ? (
              <span className="text-muted-foreground">{placeholder}</span>
            ) : (
              <>
                {selectedLabels.slice(0, maxBadges).map((selectedLabel) => (
                  <Badge key={selectedLabel} variant="secondary">
                    {selectedLabel}
                  </Badge>
                ))}
                {selectedLabels.length > maxBadges ? (
                  <Badge variant="outline">+{selectedLabels.length - maxBadges} more</Badge>
                ) : null}
              </>
            )}
          </span>
          <ChevronsUpDownIcon aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-56 p-0">
        {searchable ? (
          <div className="border-b p-2">
            <Input
              aria-label={searchLabel}
              aria-controls={groupId}
              autoComplete="off"
              placeholder={`${searchLabel}…`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        ) : null}
        <div
          id={groupId}
          role="group"
          aria-labelledby={labelId}
          className="flex max-h-60 flex-col gap-1 overflow-y-auto p-1"
        >
          {visible.map((option) => (
            <label
              key={option.value}
              className={cn(
                "flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground",
                option.disabled && "pointer-events-none opacity-50",
              )}
            >
              <Checkbox
                checked={selected.has(option.value)}
                disabled={option.disabled}
                onCheckedChange={(checked) => toggle(option.value, checked === true)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </div>
        <p
          role="status"
          className={cn("px-3 py-2 text-sm text-muted-foreground", status === "" && "sr-only")}
        >
          {status}
        </p>
        {values.length > 0 ? (
          <div className="border-t p-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => onValuesChange([])}
            >
              {clearLabel}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
