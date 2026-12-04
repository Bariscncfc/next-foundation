"use client";

import type { Column, RowData } from "@tanstack/react-table";
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export interface DataTableColumnHeaderProps<TData extends RowData, TValue> {
  readonly column: Column<TData, TValue>;
  readonly title: string;
  readonly className?: string;
}

// Sorting cycles ascending -> descending -> unsorted. The sort state is announced through the
// header cell's `aria-sort`, so the button only carries the column name.
export function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort()) {
    return <span className={className}>{title}</span>;
  }

  const sorted = column.getIsSorted();
  const Icon =
    sorted === "asc" ? ArrowUpIcon : sorted === "desc" ? ArrowDownIcon : ChevronsUpDownIcon;

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("-ml-2.5 h-8", className)}
      onClick={() => column.toggleSorting(undefined, false)}
    >
      {title}
      <Icon aria-hidden="true" className={cn("size-4", !sorted && "text-muted-foreground")} />
    </Button>
  );
}
