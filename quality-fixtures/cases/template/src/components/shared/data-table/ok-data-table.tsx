// expect: clean
"use client";

import type { ColumnDef } from "@tanstack/react-table";

import { DataTable } from "@/components/shared/data-table/data-table";
import { DataTablePagination } from "@/components/shared/data-table/data-table-pagination";
import { useDataTable } from "@/components/shared/data-table/use-data-table";

interface Row {
  id: string;
  name: string;
}

const columns: ColumnDef<Row>[] = [{ accessorKey: "name", header: "Name" }];

export function ExampleTable({ rows }: { rows: Row[] }) {
  const table = useDataTable({
    mode: "client",
    data: rows,
    columns,
    getRowId: (row) => row.id,
  });

  return (
    <>
      <DataTable table={table} caption="Example rows" />
      <DataTablePagination table={table} />
    </>
  );
}
