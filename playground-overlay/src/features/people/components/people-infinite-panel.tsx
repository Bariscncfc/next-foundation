"use client";

import { useInfiniteQuery } from "@tanstack/react-query";

import { ContentCard } from "@/components/shared/content/content-card";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { describeQueryError } from "@/lib/query/errors";

import { peopleQueries } from "../api/people.client";
import { usePeopleSearchParams } from "../hooks/use-people-search-params";

/**
 * Cursor-based infinite list. It reads the same filters as the page list (without the page: the
 * position is the cursor) and is purely client-driven: there is no server prefetch for it.
 */
export function PeopleInfinitePanel() {
  const {
    filters: { search, role, sortDirection },
  } = usePeopleSearchParams();
  const query = useInfiniteQuery(peopleQueries.infinite({ search, role, sortDirection }));

  const loadMore = () => {
    // fetchNextPage would otherwise restart a request that is already in flight.
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };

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
  } else {
    const people = query.data.pages.flatMap((page) => page.items);
    content =
      people.length === 0 ? (
        <EmptyState as="h3" title="No people match these filters" />
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="divide-y rounded-lg border">
            {people.map((person) => (
              <li key={person.id} className="flex items-center gap-3 px-3 py-2">
                <span className="flex-1 text-sm">{person.name}</span>
                <Badge variant="secondary">{person.role}</Badge>
              </li>
            ))}
          </ul>
          {query.isFetchNextPageError ? (
            <p role="alert" className="text-sm text-destructive">
              More people could not be loaded. {describeQueryError(query.error).message}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground">
              {people.length} loaded{query.hasNextPage ? "" : " (end of list)"}
            </span>
            {query.hasNextPage ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={query.isFetchingNextPage}
                onClick={loadMore}
              >
                {query.isFetchingNextPage
                  ? "Loading…"
                  : query.isFetchNextPageError
                    ? "Try again"
                    : "Load more"}
              </Button>
            ) : null}
          </div>
        </div>
      );
  }

  return (
    <ContentCard
      as="h2"
      title="People (cursor-based, infinite)"
      description="Load more appends the next cursor page. The same filters apply."
    >
      {content}
    </ContentCard>
  );
}
