"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { LockIcon } from "lucide-react";

import { DataTableColumnHeader } from "@/components/shared/data-table/data-table-column-header";
import { DataTableRowActions } from "@/components/shared/data-table/data-table-row-actions";
import { createSelectionColumn } from "@/components/shared/data-table/data-table-selection-column";
import { Badge } from "@/components/ui/badge";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { formatDateOnly, isDateOnly } from "@/utils/dates";

import { PRIORITY_LABELS, type Project, STATUS_LABELS } from "../schemas/project.schema";
import { PROJECT_SORT_FIELDS } from "../schemas/project-search-params";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});
const timestamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

function isServerSortable(columnId: string): boolean {
  return Object.hasOwn(PROJECT_SORT_FIELDS, columnId);
}

export interface ProjectColumnActions {
  readonly onEdit: (project: Project) => void;
  readonly onDelete: (project: Project) => void;
}

// Row actions follow the server's per-row `capabilities`; the server re-checks every request.
export function createProjectColumns({
  onEdit,
  onDelete,
}: ProjectColumnActions): ColumnDef<Project>[] {
  const columns: ColumnDef<Project>[] = [
    createSelectionColumn<Project>({ rowLabel: (project) => `Select ${project.name}` }),
    {
      accessorKey: "name",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
      meta: { label: "Name" },
      enableHiding: false,
      cell: ({ row }) => (
        <span className="flex items-center gap-2 font-medium">
          {row.original.name}
          {row.original.confidential ? (
            <LockIcon aria-label="Confidential" className="size-3.5 text-muted-foreground" />
          ) : null}
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      meta: { label: "Status" },
      cell: ({ row }) => (
        <Badge variant={row.original.status === "archived" ? "outline" : "secondary"}>
          {STATUS_LABELS[row.original.status]}
        </Badge>
      ),
    },
    {
      accessorKey: "priority",
      header: "Priority",
      meta: { label: "Priority" },
      cell: ({ row }) => PRIORITY_LABELS[row.original.priority],
    },
    {
      accessorKey: "ownerName",
      header: "Owner",
      meta: { label: "Owner" },
    },
    {
      accessorKey: "budget",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Budget" />,
      meta: { label: "Budget", className: "text-right" },
      cell: ({ row }) =>
        row.original.budget === null ? (
          <span className="text-muted-foreground">Not set</span>
        ) : (
          <span className="tabular-nums">{currency.format(row.original.budget)}</span>
        ),
    },
    {
      accessorKey: "startDate",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Start" />,
      meta: { label: "Start date" },
      cell: ({ row }) =>
        isDateOnly(row.original.startDate) ? formatDateOnly(row.original.startDate) : "—",
    },
    {
      accessorKey: "updatedAt",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
      meta: { label: "Last updated" },
      // A UTC instant from the server, shown in the viewer's local time zone.
      cell: ({ row }) => timestamp.format(new Date(row.original.updatedAt)),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      size: 48,
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => {
        const project = row.original;
        const { canEdit, canDelete } = project.capabilities;
        if (!canEdit && !canDelete) return null;
        return (
          <DataTableRowActions label={`Actions for ${project.name}`}>
            {canEdit ? (
              <DropdownMenuItem onSelect={() => onEdit(project)}>Edit</DropdownMenuItem>
            ) : null}
            {canDelete ? (
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(project)}>
                Delete
              </DropdownMenuItem>
            ) : null}
          </DataTableRowActions>
        );
      },
    },
  ];

  return columns.map((column) =>
    column.id === "select" || column.id === "actions"
      ? column
      : {
          ...column,
          enableSorting: "accessorKey" in column && isServerSortable(String(column.accessorKey)),
        },
  );
}
