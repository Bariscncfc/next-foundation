"use client";
"use no memo";

import { useInfiniteQuery } from "@tanstack/react-query";
import {
  type ColumnDef,
  functionalUpdate,
  type PaginationState,
  type Updater,
} from "@tanstack/react-table";
import { useState } from "react";
import { toast } from "sonner";

import { DataTable } from "@/components/shared/data-table/data-table";
import { DataTablePagination } from "@/components/shared/data-table/data-table-pagination";
import { useDataTable } from "@/components/shared/data-table/use-data-table";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { Badge } from "@/components/ui/badge";
import type { ServerPaginationInfo } from "@/lib/data-table/types";
import { describeQueryError } from "@/lib/query/errors";

import { PROJECT_CURSOR_PAGE_SIZE } from "../api/projects.api";
import { projectQueries } from "../api/projects.client";
import type { ProjectsScope } from "../api/projects.keys";
import { type Project, STATUS_LABELS } from "../schemas/project.schema";

const columns: ColumnDef<Project>[] = [
  { accessorKey: "name", header: "Name", meta: { label: "Name" } },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <Badge variant="secondary">{STATUS_LABELS[row.original.status]}</Badge>,
  },
  { accessorKey: "ownerName", header: "Owner" },
];

/**
 * Cursor pagination: the backend returns a page and a `nextCursor`, never a total. Loaded pages stay
 * in the infinite query; the visible page index is local. There is no "Last" button and no "of N",
 * because nobody knows N.
 */
export function ProjectsCursorTable({ scope }: { readonly scope: ProjectsScope }) {
  const cursor = useInfiniteQuery(projectQueries.cursorList(scope));
  const [pageIndex, setPageIndex] = useState(0);
  const pages = cursor.data?.pages ?? [];
  const visibleIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const pagination: PaginationState = {
    pageIndex: visibleIndex,
    pageSize: PROJECT_CURSOR_PAGE_SIZE,
  };
  const serverPagination: ServerPaginationInfo = {
    kind: "unknown-total",
    hasNextPage: visibleIndex < pages.length - 1 || cursor.hasNextPage,
  };

  const goTo = (nextIndex: number) => {
    if (nextIndex < pages.length) {
      setPageIndex(nextIndex);
      return;
    }
    if (cursor.isFetchingNextPage) return;
    void cursor.fetchNextPage().then((result) => {
      if (result.isError) toast.error(describeQueryError(result.error).message);
      else setPageIndex(nextIndex);
    });
  };

  const table = useDataTable({
    mode: "server",
    data: pages[visibleIndex]?.items ?? [],
    columns,
    getRowId: (project) => project.id,
    state: { pagination },
    serverPagination,
    onPaginationChange: (updater: Updater<PaginationState>) =>
      goTo(functionalUpdate(updater, pagination).pageIndex),
  });

  const failure = cursor.isError ? describeQueryError(cursor.error) : null;

  return (
    <div className="flex flex-col gap-4">
      <DataTable
        table={table}
        caption="Projects by name, cursor paginated"
        // A failed "next page" keeps the loaded pages on screen; it is reported by a toast.
        status={cursor.data ? "success" : cursor.status}
        isFetching={cursor.isFetchingNextPage}
        loadingLabel="Loading the next page"
        skeletonRows={PROJECT_CURSOR_PAGE_SIZE}
        errorState={
          <ErrorState
            as="h3"
            bordered={false}
            title="Projects could not be loaded"
            description={failure?.message}
            reference={failure?.reference}
            onRetry={() => void cursor.refetch()}
          />
        }
      />
      {cursor.data ? (
        <DataTablePagination
          table={table}
          serverPagination={serverPagination}
          pageSizeOptions={[PROJECT_CURSOR_PAGE_SIZE]}
        />
      ) : null}
    </div>
  );
}
