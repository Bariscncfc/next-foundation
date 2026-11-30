"use client";
"use no memo";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef, ColumnFiltersState, SortingState } from "@tanstack/react-table";
import { useMemo, useState } from "react";

import { DataTable } from "@/components/shared/data-table/data-table";
import { DataTableColumnHeader } from "@/components/shared/data-table/data-table-column-header";
import { DataTableFacetedFilter } from "@/components/shared/data-table/data-table-faceted-filter";
import { DataTablePagination } from "@/components/shared/data-table/data-table-pagination";
import { DataTableSearch } from "@/components/shared/data-table/data-table-search";
import { DataTableToolbar } from "@/components/shared/data-table/data-table-toolbar";
import { useDataTable } from "@/components/shared/data-table/use-data-table";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { describeQueryError } from "@/lib/query/errors";

import { projectQueries } from "../api/projects.client";
import type { ProjectsScope } from "../api/projects.keys";
import type { ProjectOwner } from "../schemas/project.schema";

const OWNER_LIMIT = 100;

const columns: ColumnDef<ProjectOwner>[] = [
  {
    accessorKey: "name",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
    meta: { label: "Name" },
  },
  {
    accessorKey: "department",
    header: ({ column }) => <DataTableColumnHeader column={column} title="Department" />,
    meta: { label: "Department" },
    filterFn: "arrIncludesSome",
    size: 200,
  },
];

/**
 * Client mode: one small, complete list (every owner of the tenant) is searched, filtered, sorted,
 * and paginated in the browser. This state is local and short-lived, so it stays out of the URL.
 */
export function OwnersTable({ scope }: { readonly scope: ProjectsScope }) {
  const owners = useQuery(projectQueries.owners(scope, "", OWNER_LIMIT));
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [sorting, setSorting] = useState<SortingState>([{ id: "name", desc: false }]);
  const data = useMemo(() => owners.data?.items ?? [], [owners.data]);

  const table = useDataTable({
    mode: "client",
    data,
    columns,
    getRowId: (owner) => owner.id,
    state: { globalFilter, columnFilters, sorting },
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onSortingChange: setSorting,
    globalFilterFn: "includesString",
    initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
  });

  const departmentColumn = table.getColumn("department");
  const departmentCounts = departmentColumn?.getFacetedUniqueValues() ?? new Map<unknown, number>();
  const departmentOptions = [...new Set(data.map((owner) => owner.department))]
    .sort((a, b) => a.localeCompare(b))
    .map((department) => ({
      value: department,
      label: department,
      count: departmentCounts.get(department) ?? 0,
    }));
  const selectedDepartments = readStringArray(departmentColumn?.getFilterValue());
  const isFiltered = globalFilter !== "" || columnFilters.length > 0;
  const failure = owners.isError ? describeQueryError(owners.error) : null;

  return (
    <div className="flex flex-col gap-4">
      <DataTableToolbar
        isFiltered={isFiltered}
        onReset={() => {
          setGlobalFilter("");
          setColumnFilters([]);
        }}
      >
        <DataTableSearch
          value={globalFilter}
          onValueChange={setGlobalFilter}
          label="Search owners"
          placeholder="Search owners…"
          debounceMs={0}
          className="w-full sm:w-64"
        />
        <DataTableFacetedFilter
          title="Department"
          options={departmentOptions}
          selected={selectedDepartments}
          onSelectedChange={(values) =>
            departmentColumn?.setFilterValue(values.length === 0 ? undefined : values)
          }
          multiple
        />
      </DataTableToolbar>
      <DataTable
        table={table}
        caption="Project owners"
        status={owners.status}
        isFetching={owners.isFetching}
        loadingLabel="Loading owners"
        emptyState={
          <EmptyState
            as="h3"
            bordered={false}
            title={isFiltered ? "No owners match" : "No owners"}
            description={isFiltered ? "Change or clear the filters." : undefined}
          />
        }
        errorState={
          <ErrorState
            as="h3"
            bordered={false}
            title="Owners could not be loaded"
            description={failure?.message}
            reference={failure?.reference}
            onRetry={() => void owners.refetch()}
          />
        }
      />
      {owners.data ? <DataTablePagination table={table} pageSizeOptions={[5, 10, 20]} /> : null}
    </div>
  );
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}
