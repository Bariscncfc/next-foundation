"use client";
"use no memo";

import { useMutation, useQuery } from "@tanstack/react-query";
import { functionalUpdate, type RowSelectionState, type Updater } from "@tanstack/react-table";
import { PlusIcon } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable } from "@/components/shared/data-table/data-table";
import { DataTableColumnVisibility } from "@/components/shared/data-table/data-table-column-visibility";
import { DataTableDateRangeFilter } from "@/components/shared/data-table/data-table-date-range-filter";
import { DataTableFacetedFilter } from "@/components/shared/data-table/data-table-faceted-filter";
import { DataTablePagination } from "@/components/shared/data-table/data-table-pagination";
import { DataTableSearch } from "@/components/shared/data-table/data-table-search";
import { DataTableSelectionActions } from "@/components/shared/data-table/data-table-selection-actions";
import { DataTableToolbar } from "@/components/shared/data-table/data-table-toolbar";
import { useDataTable } from "@/components/shared/data-table/use-data-table";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { usePermission } from "@/hooks/use-rbac";
import { getSelectedRowIds, retainVisibleSelection } from "@/lib/data-table/state";
import type { ServerPaginationInfo } from "@/lib/data-table/types";
import { describeQueryError } from "@/lib/query/errors";

import { projectMutations, projectQueries } from "../api/projects.client";
import type { ProjectsScope } from "../api/projects.keys";
import { useProjectTableState } from "../hooks/use-project-table-state";
import {
  PRIORITY_LABELS,
  type Project,
  PROJECT_PRIORITIES,
  PROJECT_STATUSES,
  STATUS_LABELS,
} from "../schemas/project.schema";
import { PROJECT_PAGE_SIZES } from "../schemas/project-search-params";
import { createProjectColumns } from "./project-columns";
import { CreateProjectSheet, EditProjectSheet } from "./project-editor";

const statusOptions = PROJECT_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }));
const priorityOptions = PROJECT_PRIORITIES.map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
}));
const confidentialOptions = [
  { value: "true", label: "Confidential" },
  { value: "false", label: "Not confidential" },
] as const;

type EditorTarget =
  { readonly kind: "create" } | { readonly kind: "edit"; readonly project: Project };

/**
 * Server mode: the backend filters, sorts, and paginates; the table renders one page. All table
 * state comes from the URL, the rows come from TanStack Query, and the actions come from the
 * server's per-row capabilities plus the user's permissions. The server re-checks every request.
 */
export function ProjectsTable({ scope }: { readonly scope: ProjectsScope }) {
  const simulateId = useId();
  const tableState = useProjectTableState();
  const canCreate = usePermission("projects:write");
  const [simulateFailure, setSimulateFailure] = useState(false);
  const projects = useQuery(projectQueries.pageList(scope, tableState.query, { simulateFailure }));
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const remove = useMutation(projectMutations.remove(scope));
  const bulkArchive = useMutation(projectMutations.bulkArchive(scope));

  const rows = useMemo(() => projects.data?.items ?? [], [projects.data]);

  // A selection belongs to one result (query) and only to rows that are on screen: changing the
  // page, a filter, or the sort starts over, and rows that disappear after a refetch drop out.
  const selectionKey = JSON.stringify(tableState.query);
  const [selection, setSelection] = useState<{ key: string; rows: RowSelectionState }>({
    key: selectionKey,
    rows: {},
  });
  const visibleIds = projects.isPlaceholderData ? [] : rows.map((project) => project.id);
  const currentSelection = (state: { key: string; rows: RowSelectionState }) =>
    retainVisibleSelection(state.key === selectionKey ? state.rows : {}, visibleIds);
  const rowSelection = currentSelection(selection);
  const selectedIds = getSelectedRowIds(rowSelection);
  const clearSelection = () => setSelection({ key: selectionKey, rows: {} });

  const columns = useMemo(
    () =>
      createProjectColumns({
        onEdit: (project) => setEditor({ kind: "edit", project }),
        onDelete: setPendingDelete,
      }),
    [],
  );

  const serverPagination: ServerPaginationInfo = {
    kind: "total",
    totalRows: projects.data?.totalItems ?? 0,
  };

  const table = useDataTable({
    mode: "server",
    data: rows,
    columns,
    getRowId: (project) => project.id,
    state: { pagination: tableState.pagination, sorting: tableState.sorting, rowSelection },
    serverPagination,
    onPaginationChange: tableState.onPaginationChange,
    onSortingChange: tableState.onSortingChange,
    onRowSelectionChange: (updater: Updater<RowSelectionState>) =>
      setSelection((previous) => ({
        key: selectionKey,
        rows: functionalUpdate(updater, currentSelection(previous)),
      })),
    enableRowSelection: (row) => row.original.capabilities.canEdit,
    // The URL cannot tell "no sort" from "default sort", so a column toggles asc <-> desc only.
    enableSortingRemoval: false,
  });

  // Deleting the only row of the last page leaves the URL pointing past the end: move back to the
  // new last page, replacing the history entry instead of adding one.
  const { replacePageIndex } = tableState;
  const pageIndex = tableState.pagination.pageIndex;
  const totalPages = projects.isPlaceholderData ? undefined : projects.data?.totalPages;
  useEffect(() => {
    if (totalPages === undefined) return;
    const lastPageIndex = Math.max(0, totalPages - 1);
    if (pageIndex > lastPageIndex) replacePageIndex(lastPageIndex);
  }, [pageIndex, totalPages, replacePageIndex]);

  const failure = projects.isError ? describeQueryError(projects.error) : null;
  const { state, isFiltered } = tableState;

  return (
    <div className="flex flex-col gap-4">
      <DataTableToolbar
        isFiltered={isFiltered}
        onReset={tableState.resetFilters}
        actions={
          <>
            <DataTableColumnVisibility table={table} />
            {canCreate ? (
              <Button size="sm" onClick={() => setEditor({ kind: "create" })}>
                <PlusIcon aria-hidden="true" />
                New project
              </Button>
            ) : null}
          </>
        }
      >
        <DataTableSearch
          value={state.q}
          onValueChange={tableState.setSearch}
          label="Search projects"
          placeholder="Search projects…"
          className="w-full sm:w-64"
        />
        <DataTableFacetedFilter
          title="Status"
          options={statusOptions}
          selected={state.status}
          onSelectedChange={tableState.setStatuses}
          multiple
        />
        <DataTableFacetedFilter
          title="Priority"
          options={priorityOptions}
          selected={state.priority === undefined ? [] : [state.priority]}
          onSelectedChange={(values) => tableState.setPriority(values[0])}
        />
        <DataTableFacetedFilter
          title="Confidential"
          options={confidentialOptions}
          selected={state.confidential === undefined ? [] : [state.confidential ? "true" : "false"]}
          onSelectedChange={(values) =>
            tableState.setConfidential(values[0] === undefined ? undefined : values[0] === "true")
          }
        />
        <DataTableDateRangeFilter
          title="Start date"
          value={{ from: state.from, to: state.to }}
          onValueChange={tableState.setStartRange}
        />
      </DataTableToolbar>

      <DataTableSelectionActions selectedCount={selectedIds.length} onClear={clearSelection}>
        <Button size="sm" variant="outline" onClick={() => setArchiveOpen(true)}>
          Archive selected
        </Button>
      </DataTableSelectionActions>

      <DataTable
        table={table}
        caption="Projects"
        status={projects.status}
        isFetching={projects.isFetching}
        loadingLabel="Loading projects"
        skeletonRows={tableState.pagination.pageSize}
        emptyState={
          isFiltered ? (
            <EmptyState
              as="h3"
              bordered={false}
              title="No projects match these filters"
              description="Change or clear the filters to see more projects."
              action={
                <Button variant="outline" size="sm" onClick={tableState.resetFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              as="h3"
              bordered={false}
              title="No projects yet"
              description={
                canCreate
                  ? "Create the first project for your team."
                  : "Projects your team creates appear here."
              }
            />
          )
        }
        errorState={
          <ErrorState
            as="h3"
            bordered={false}
            title="Projects could not be loaded"
            description={failure?.message}
            reference={failure?.reference}
            onRetry={() => void projects.refetch()}
          />
        }
      />

      {projects.data ? (
        <DataTablePagination
          table={table}
          serverPagination={serverPagination}
          pageSizeOptions={PROJECT_PAGE_SIZES}
        />
      ) : null}

      <div className="flex items-center gap-2 rounded-md border border-dashed p-3">
        <Switch id={simulateId} checked={simulateFailure} onCheckedChange={setSimulateFailure} />
        <Label htmlFor={simulateId} className="font-normal">
          Showcase: make the list request fail with a 503
        </Label>
      </div>

      {editor?.kind === "create" ? (
        <CreateProjectSheet scope={scope} onClose={() => setEditor(null)} />
      ) : null}
      {editor?.kind === "edit" ? (
        <EditProjectSheet
          key={editor.project.id}
          project={editor.project}
          scope={scope}
          onClose={() => setEditor(null)}
        />
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={pendingDelete ? `Delete ${pendingDelete.name}?` : "Delete project?"}
        description="The project and its attachments are removed for everyone. This cannot be undone."
        confirmLabel="Delete project"
        pendingLabel="Deleting…"
        variant="destructive"
        onConfirm={async () => {
          if (pendingDelete === null) return;
          await remove.mutateAsync(pendingDelete.id);
          toast.success(`${pendingDelete.name} was deleted.`);
        }}
        onError={(error) => toast.error(describeQueryError(error).message)}
      />

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={`Archive ${selectedIds.length === 1 ? "1 project" : `${selectedIds.length} projects`}?`}
        description="Archived projects become read-only. Only the selected rows on this page are archived."
        confirmLabel="Archive"
        pendingLabel="Archiving…"
        onConfirm={async () => {
          const result = await bulkArchive.mutateAsync(selectedIds);
          clearSelection();
          toast.success(
            result.skipped.length === 0
              ? `${result.archived.length} archived.`
              : `${result.archived.length} archived, ${result.skipped.length} skipped (no access or already archived).`,
          );
        }}
        onError={(error) => toast.error(describeQueryError(error).message)}
      />
    </div>
  );
}
