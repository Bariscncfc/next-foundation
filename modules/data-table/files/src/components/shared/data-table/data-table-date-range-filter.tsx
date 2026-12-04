"use client";

import type { Locale } from "date-fns";
import { CalendarIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LazyCalendar, preloadCalendar } from "@/components/ui/calendar-lazy";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { type DateOnly, formatDateOnly, fromDateOnly, toDateOnly } from "@/utils/dates";

export interface DataTableDateRange {
  readonly from?: DateOnly;
  readonly to?: DateOnly;
}

export interface DataTableDateRangeFilterProps {
  readonly title: string;
  /** Controlled range of calendar dates, already validated (for example by `dateOnlyParam()`). */
  readonly value: DataTableDateRange;
  readonly onValueChange: (value: DataTableDateRange) => void;
  readonly displayFormat?: string;
  readonly locale?: Locale;
  readonly clearLabel?: string;
}

// Filters by calendar dates (`YYYY-MM-DD`). Whether "to" is inclusive, and how a date maps to the
// backend's time zone, is part of the feature's API contract, not of this component.
export function DataTableDateRangeFilter({
  title,
  value,
  onValueChange,
  displayFormat = "PP",
  locale,
  clearLabel = "Clear dates",
}: DataTableDateRangeFilterProps) {
  const from = value.from ? fromDateOnly(value.from) : undefined;
  const to = value.to ? fromDateOnly(value.to) : undefined;
  const hasValue = Boolean(value.from || value.to);
  const format = (date: DateOnly | undefined) =>
    date ? formatDateOnly(date, displayFormat, { locale }) : "…";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-dashed"
          onPointerEnter={preloadCalendar}
          onFocus={preloadCalendar}
        >
          <CalendarIcon aria-hidden="true" />
          {title}
          {hasValue ? (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              <Badge variant="secondary">
                {format(value.from)} – {format(value.to)}
              </Badge>
            </>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <LazyCalendar
          mode="range"
          numberOfMonths={2}
          selected={from ? { from, to } : undefined}
          defaultMonth={from}
          locale={locale}
          onSelect={(range) =>
            onValueChange({
              from: range?.from ? toDateOnly(range.from) : undefined,
              to: range?.to ? toDateOnly(range.to) : undefined,
            })
          }
        />
        {hasValue ? (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => onValueChange({})}
            >
              {clearLabel}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
