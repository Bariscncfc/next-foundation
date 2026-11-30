"use client";

import { PlusCircleIcon } from "lucide-react";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import type { DataTableFilterOption } from "@/lib/data-table/types";

export interface DataTableFacetedFilterProps<TValue extends string> {
  readonly title: string;
  readonly options: readonly DataTableFilterOption<TValue>[];
  /** Controlled selection, already validated against `options` (for example by a URL schema). */
  readonly selected: readonly TValue[];
  readonly onSelectedChange: (values: TValue[]) => void;
  /** `false` renders a single-choice filter (radio buttons), such as a boolean filter. */
  readonly multiple?: boolean;
  readonly clearLabel?: string;
}

// Selection is emitted in option order, so the serialized URL is the same whatever order the user
// clicked in. The component is controlled and works for both client and server tables.
export function DataTableFacetedFilter<TValue extends string>({
  title,
  options,
  selected,
  onSelectedChange,
  multiple = true,
  clearLabel = "Clear filter",
}: DataTableFacetedFilterProps<TValue>) {
  const titleId = useId();
  const selectedSet = new Set<string>(selected);
  const selectedOptions = options.filter((option) => selectedSet.has(option.value));

  const toggle = (value: TValue, checked: boolean) => {
    const next = new Set<string>(selected);
    if (checked) next.add(value);
    else next.delete(value);
    onSelectedChange(
      options.filter((option) => next.has(option.value)).map((option) => option.value),
    );
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="border-dashed">
          <PlusCircleIcon aria-hidden="true" />
          {title}
          {selectedOptions.length > 0 ? (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              {selectedOptions.length > 2 ? (
                <Badge variant="secondary">{selectedOptions.length} selected</Badge>
              ) : (
                selectedOptions.map((option) => (
                  <Badge key={option.value} variant="secondary">
                    {option.label}
                  </Badge>
                ))
              )}
            </>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        <p id={titleId} className="px-1 pb-2 text-sm font-medium">
          {title}
        </p>
        {multiple ? (
          <div role="group" aria-labelledby={titleId} className="flex flex-col gap-1">
            {options.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-2 rounded-sm px-1 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
              >
                <Checkbox
                  checked={selectedSet.has(option.value)}
                  onCheckedChange={(checked) => toggle(option.value, checked === true)}
                />
                <span className="flex-1">{option.label}</span>
                {option.count === undefined ? null : (
                  <span className="text-xs text-muted-foreground tabular-nums">{option.count}</span>
                )}
              </label>
            ))}
          </div>
        ) : (
          <RadioGroup
            aria-labelledby={titleId}
            value={selected[0] ?? ""}
            onValueChange={(value) => {
              const option = options.find((candidate) => candidate.value === value);
              if (option) onSelectedChange([option.value]);
            }}
            className="gap-1"
          >
            {options.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-2 rounded-sm px-1 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
              >
                <RadioGroupItem value={option.value} />
                <span className="flex-1">{option.label}</span>
                {option.count === undefined ? null : (
                  <span className="text-xs text-muted-foreground tabular-nums">{option.count}</span>
                )}
              </label>
            ))}
          </RadioGroup>
        )}
        {selected.length > 0 ? (
          <>
            <Separator className="my-2" />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => onSelectedChange([])}
            >
              {clearLabel}
            </Button>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
