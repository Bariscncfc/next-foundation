"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownAZIcon, ArrowUpAZIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { ContentCard } from "@/components/shared/content/content-card";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { describeQueryError } from "@/lib/query/errors";
import { type Density, useDensityRehydration, useDensityStore } from "@/stores/density.store";
import { cn } from "@/utils/cn";

import { peopleQueries } from "../api/people.client";
import { usePeopleSearchParams } from "../hooks/use-people-search-params";
import { type PersonPage, personRoleSchema } from "../schemas/people.schema";
import { useSelectionStore } from "../stores/selection-store-context";
import { PeopleSearchInput } from "./people-search-input";

const ROLE_OPTIONS = ["all", ...personRoleSchema.options] as const;
const DENSITIES: readonly Density[] = ["comfortable", "compact"];

function hasNextPage(data: PersonPage) {
  return data.totalPages === undefined
    ? data.items.length === data.pageSize
    : data.page < data.totalPages;
}

function DensityToggle() {
  const density = useDensityStore((state) => state.density);
  const setDensity = useDensityStore((state) => state.setDensity);
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      value={density}
      onValueChange={(next) => {
        const selected = DENSITIES.find((candidate) => candidate === next);
        if (selected) setDensity(selected);
      }}
      aria-label="Row density"
    >
      {DENSITIES.map((option) => (
        <ToggleGroupItem key={option} value={option} className="capitalize">
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function PersonRow({
  id,
  name,
  role,
  selectedId,
  onOpen,
}: {
  id: string;
  name: string;
  role: string;
  selectedId: string | undefined;
  onOpen: (id: string) => void;
}) {
  const density = useDensityStore((state) => state.density);
  const isChecked = useSelectionStore((state) => state.selectedIds.includes(id));
  const toggle = useSelectionStore((state) => state.toggle);
  return (
    <li
      className={cn(
        "flex items-center gap-3 px-3",
        density === "compact" ? "py-1" : "py-3",
        id === selectedId && "bg-muted",
      )}
    >
      <Checkbox
        checked={isChecked}
        onCheckedChange={() => toggle(id)}
        aria-label={`Select ${name} for a bulk action`}
      />
      <Button
        type="button"
        variant="link"
        className="h-auto flex-1 justify-start p-0"
        aria-current={id === selectedId ? "true" : undefined}
        onClick={() => onOpen(id)}
      >
        {name}
      </Button>
      <Badge variant="secondary">{role}</Badge>
    </li>
  );
}

function BulkBar() {
  const { selectedIds, clear } = useSelectionStore(
    useShallow((state) => ({ selectedIds: state.selectedIds, clear: state.clear })),
  );
  if (selectedIds.length === 0) return null;
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
      <span>{selectedIds.length} selected</span>
      <Button type="button" variant="ghost" size="sm" onClick={clear}>
        Clear selection
      </Button>
    </div>
  );
}

/**
 * Page-based list: server-prefetched and hydrated for the initial URL, then client-driven. The
 * URL owns the filters, TanStack Query owns the data, and Zustand owns only the density
 * preference and the transient row selection.
 */
export function PeopleListPanel() {
  useDensityRehydration();
  const queryClient = useQueryClient();
  const params = usePeopleSearchParams();
  const { filters } = params;

  // `keepPreviousData` keeps the previous page on screen while the next one loads.
  const query = useQuery({ ...peopleQueries.list(filters), placeholderData: keepPreviousData });

  const prefetchPage = (page: number) =>
    void queryClient.prefetchQuery(peopleQueries.list({ ...filters, page }));

  const isFiltered = filters.search !== "" || filters.role !== "all";

  let content;
  if (query.isPending) {
    content = <LoadingState showLabel label="Loading people…" />;
  } else if (query.data === undefined) {
    const { message, reference } = describeQueryError(query.error);
    content = (
      <ErrorState
        as="h3"
        title="People could not be loaded"
        description={message}
        reference={reference}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.data.items.length === 0) {
    content = (
      <EmptyState
        as="h3"
        title={isFiltered ? "No people match these filters" : "No people yet"}
        description={isFiltered ? "Try a different search or role." : "Add the first person below."}
        action={
          isFiltered ? (
            <Button type="button" variant="outline" onClick={params.clearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
      />
    );
  } else {
    const data = query.data;
    content = (
      <div className="flex flex-col gap-3">
        <ul
          aria-busy={query.isPlaceholderData}
          className={cn(
            "divide-y rounded-lg border transition-opacity",
            query.isPlaceholderData && "opacity-60",
          )}
        >
          {data.items.map((person) => (
            <PersonRow
              key={person.id}
              id={person.id}
              name={person.name}
              role={person.role}
              selectedId={params.personId}
              onOpen={params.selectPerson}
            />
          ))}
        </ul>
        {query.isError ? (
          <p role="alert" className="text-sm text-destructive">
            The list could not be refreshed. {describeQueryError(query.error).message}{" "}
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => void query.refetch()}
            >
              Retry
            </Button>
          </p>
        ) : null}
        <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={data.page <= 1}
            onClick={() => params.setPage(data.page - 1)}
            onPointerEnter={() => data.page > 1 && prefetchPage(data.page - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {data.page}
            {data.totalPages === undefined ? "" : ` of ${data.totalPages}`}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasNextPage(data) || query.isPlaceholderData}
            onClick={() => params.setPage(data.page + 1)}
            onPointerEnter={() => prefetchPage(data.page + 1)}
            onFocus={() => prefetchPage(data.page + 1)}
          >
            Next
          </Button>
        </nav>
      </div>
    );
  }

  return (
    <ContentCard
      as="h2"
      title="People (page-based)"
      description="Server-prefetched for the first render, then fetched by the browser. Filters, page, and selection are in the URL."
      action={
        <span role="status" className="text-xs text-muted-foreground">
          {query.isFetching && !query.isPending ? "Updating…" : ""}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <PeopleSearchInput value={filters.search} onCommit={params.setSearch} />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={0}
            value={filters.role}
            onValueChange={(next) => {
              const role = ROLE_OPTIONS.find((candidate) => candidate === next);
              if (role) params.setRole(role);
            }}
            aria-label="Filter by role"
          >
            {ROLE_OPTIONS.map((option) => (
              <ToggleGroupItem key={option} value={option} className="capitalize">
                {option}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              params.setSortDirection(filters.sortDirection === "asc" ? "desc" : "asc")
            }
            aria-label={`Sort by name, currently ${filters.sortDirection === "asc" ? "ascending" : "descending"}`}
          >
            {filters.sortDirection === "asc" ? <ArrowDownAZIcon /> : <ArrowUpAZIcon />}
            Name
          </Button>
          <DensityToggle />
        </div>
        <BulkBar />
        {content}
      </div>
    </ContentCard>
  );
}
