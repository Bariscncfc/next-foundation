"use client";

import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { type KeyboardEvent, type Ref, useEffect, useId, useRef, useState } from "react";
import type { FieldPathByValue, FieldValues } from "react-hook-form";

import {
  type FormControlProps,
  FormField,
  type FormFieldBaseProps,
  type FormOption,
} from "@/components/shared/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/utils/cn";

export interface FormComboboxProps<
  TFieldValues extends FieldValues,
  TName extends FieldPathByValue<TFieldValues, string | undefined>,
  TTransformedValues,
  TValue extends string,
> extends FormFieldBaseProps<TFieldValues, TName, TTransformedValues> {
  readonly options: readonly FormOption<TValue>[];
  readonly placeholder?: string;
  readonly searchLabel?: string;
  readonly searchPlaceholder?: string;
  readonly emptyLabel?: string;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
  /**
   * When provided, the caller owns filtering (for example a TanStack Query keyed by the search
   * text) and `options` is rendered as-is. Calls are debounced by `searchDebounceMs`.
   */
  readonly onSearchChange?: (query: string) => void;
  readonly searchDebounceMs?: number;
  /** Label for the current value when it is not among the loaded `options` (edit forms). */
  readonly valueLabel?: string;
  readonly clearable?: boolean;
  readonly clearLabel?: string;
  readonly onValueChange?: (value: TValue | "") => void;
}

export function FormCombobox<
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
  onValueChange,
  ...comboboxProps
}: FormComboboxProps<TFieldValues, TName, TTransformedValues, TValue>) {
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
        <ComboboxControl
          {...comboboxProps}
          value={typeof field.value === "string" ? field.value : ""}
          onSelect={(next) => {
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

interface ComboboxControlProps<TValue extends string> extends Pick<
  FormComboboxProps<FieldValues, string, FieldValues, TValue>,
  | "options"
  | "placeholder"
  | "searchLabel"
  | "searchPlaceholder"
  | "emptyLabel"
  | "loading"
  | "loadingLabel"
  | "onSearchChange"
  | "searchDebounceMs"
  | "valueLabel"
  | "clearable"
  | "clearLabel"
> {
  readonly value: string;
  readonly onSelect: (value: TValue | "") => void;
  readonly onBlur: () => void;
  readonly triggerRef: Ref<HTMLButtonElement>;
  readonly controlProps: FormControlProps;
  readonly labelId: string;
  readonly disabled: boolean | undefined;
}

function ComboboxControl<TValue extends string>({
  value,
  onSelect,
  onBlur,
  triggerRef,
  controlProps,
  labelId,
  disabled,
  options,
  placeholder = "Select an option",
  searchLabel = "Search options",
  searchPlaceholder = "Search…",
  emptyLabel = "No results",
  loading = false,
  loadingLabel = "Loading…",
  onSearchChange,
  searchDebounceMs = 250,
  valueLabel,
  clearable = false,
  clearLabel = "Clear selection",
}: ComboboxControlProps<TValue>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<FormOption<TValue>>();
  const listId = useId();
  const valueId = useId();
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visible = onSearchChange
    ? options
    : options.filter((option) => option.label.toLocaleLowerCase().includes(normalizedQuery));
  const active = visible.length === 0 ? -1 : Math.min(activeIndex, visible.length - 1);
  const optionId = (index: number) => `${listId}-option-${index}`;

  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(`${listId}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  const current =
    options.find((option) => option.value === value) ??
    (selected?.value === value ? selected : undefined);
  const display = current?.label ?? (value === "" ? undefined : (valueLabel ?? value));

  const updateQuery = (next: string) => {
    setQuery(next);
    setActiveIndex(0);
    if (!onSearchChange) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => onSearchChange(next), searchDebounceMs);
  };

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) return;
    onBlur();
    if (query !== "") updateQuery("");
  };

  const choose = (option: FormOption<TValue> | undefined) => {
    if (!option || option.disabled) return;
    setSelected(option);
    onSelect(option.value);
    changeOpen(false);
  };

  const step = (from: number, direction: 1 | -1) => {
    for (let offset = 1; offset <= visible.length; offset += 1) {
      const index = (from + direction * offset + visible.length) % visible.length;
      if (!visible[index]?.disabled) return index;
    }
    return from;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (visible.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex(step(active, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(step(active, -1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(step(-1, 1));
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(step(visible.length, -1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      choose(visible[active]);
    }
  };

  const status = loading ? loadingLabel : visible.length === 0 ? emptyLabel : "";

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={changeOpen}>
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
            className="w-full justify-between font-normal"
          >
            <span id={valueId} className={cn("truncate", !display && "text-muted-foreground")}>
              {display ?? placeholder}
            </span>
            <ChevronsUpDownIcon aria-hidden="true" className="text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-56 p-0">
          <div className="border-b p-2">
            <Input
              role="combobox"
              aria-label={searchLabel}
              aria-autocomplete="list"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              aria-busy={loading || undefined}
              autoComplete="off"
              placeholder={searchPlaceholder}
              value={query}
              onChange={(event) => updateQuery(event.target.value)}
              onKeyDown={handleKeyDown}
            />
          </div>
          <ul
            id={listId}
            role="listbox"
            aria-label={searchLabel}
            className="max-h-60 overflow-y-auto p-1"
          >
            {visible.map((option, index) => (
              <li
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                data-active={index === active || undefined}
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => choose(option)}
                className="flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:bg-accent data-active:text-accent-foreground"
              >
                <CheckIcon
                  aria-hidden="true"
                  className={cn("size-4", option.value === value ? "opacity-100" : "opacity-0")}
                />
                <span className="flex flex-col">
                  <span>{option.label}</span>
                  {option.description ? (
                    <span className="text-xs text-muted-foreground">{option.description}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <p
            role="status"
            className={cn("px-3 py-2 text-sm text-muted-foreground", status === "" && "sr-only")}
          >
            {status}
          </p>
        </PopoverContent>
      </Popover>
      {clearable && value !== "" && !disabled ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={clearLabel}
          onClick={() => {
            setSelected(undefined);
            onSelect("");
          }}
        >
          <XIcon aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
