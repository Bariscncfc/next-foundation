"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ContentCard } from "@/components/shared/content/content-card";
import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { LoadingState } from "@/components/shared/feedback/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { describeQueryError } from "@/lib/query/errors";

import { peopleMutations, peopleQueries } from "../api/people.client";
import { usePeopleSearchParams } from "../hooks/use-people-search-params";
import type { Person } from "../schemas/people.schema";
import { useSelectionStoreApi } from "../stores/selection-store-context";

function PersonDetails({ person, onDeleted }: { person: Person; onDeleted: () => void }) {
  const [name, setName] = useState(person.name);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const selection = useSelectionStoreApi();
  const update = useMutation(peopleMutations.update(person.id));
  const remove = useMutation(peopleMutations.remove());

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (update.isPending || name.trim() === "" || name.trim() === person.name) return;
    // The call site decides what the user is told; the mutation itself shows nothing.
    update.mutate(
      { name },
      {
        onSuccess: () => toast.success("Name saved."),
        onError: (error) => toast.error(describeQueryError(error).message),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Badge variant="secondary">{person.role}</Badge>
        <span className="text-sm text-muted-foreground">id {person.id}</span>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <Label htmlFor="person-name">Name</Label>
        <div className="flex gap-2">
          <Input
            id="person-name"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
            aria-describedby="person-name-hint"
          />
          <Button type="submit" disabled={update.isPending} aria-busy={update.isPending}>
            {update.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
        <p id="person-name-hint" className="text-xs text-muted-foreground">
          The new name appears immediately and is rolled back if the request fails. A name that
          contains &quot;fail&quot; makes the fixture backend answer 500.
        </p>
      </form>
      <div>
        <Button type="button" variant="destructive" onClick={() => setConfirmOpen(true)}>
          Delete person
        </Button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete ${person.name}?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        variant="destructive"
        onConfirm={async () => {
          await remove.mutateAsync(person.id);
          selection.getState().deselect(person.id);
          toast.success("Person deleted.");
          onDeleted();
        }}
        onError={(error) => toast.error(describeQueryError(error).message)}
      />
    </div>
  );
}

/** Detail of the person selected in the URL (`?person=<id>`), with an optimistic rename. */
export function PersonDetailPanel() {
  const { personId, selectPerson } = usePeopleSearchParams();

  let content;
  if (personId === undefined) {
    content = (
      <EmptyState
        as="h3"
        title="No person selected"
        description="Choose a person in the list. The selection is stored in the URL."
      />
    );
  } else {
    content = <PersonQuery key={personId} id={personId} onClose={() => selectPerson(undefined)} />;
  }

  return (
    <ContentCard
      as="h2"
      title="Person detail"
      description="Detail query, optimistic rename, and delete with confirmation."
    >
      {content}
    </ContentCard>
  );
}

function PersonQuery({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useQuery(peopleQueries.detail(id));

  if (query.isPending) return <LoadingState showLabel label="Loading person…" />;
  if (query.data === undefined) {
    const { message, reference } = describeQueryError(query.error);
    return (
      <ErrorState
        as="h3"
        title="This person could not be loaded"
        description={message}
        reference={reference}
        onRetry={() => void query.refetch()}
        action={
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
        }
      />
    );
  }
  return <PersonDetails person={query.data} onDeleted={onClose} />;
}
