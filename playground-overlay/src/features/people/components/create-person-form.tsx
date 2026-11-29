"use client";

import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { ContentCard } from "@/components/shared/content/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isApiError } from "@/lib/api/errors";
import { describeQueryError } from "@/lib/query/errors";

import { peopleMutations } from "../api/people.client";

/** Create mutation: pending state, field error from the normalized error, and a success toast. */
export function CreatePersonForm() {
  const [name, setName] = useState("");
  const create = useMutation(peopleMutations.create());
  const fieldError = isApiError(create.error)
    ? create.error.fieldErrors.find((error) => error.field === "name")?.message
    : undefined;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (create.isPending) return;
    create.mutate(
      { name },
      {
        onSuccess: (person) => {
          setName("");
          toast.success(`${person.name} was added.`);
        },
        onError: (error) => {
          if (!fieldError) toast.error(describeQueryError(error).message);
        },
      },
    );
  };

  return (
    <ContentCard as="h2" title="Add a person" description="Create, then invalidate the lists.">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <Label htmlFor="new-person-name">Name</Label>
        <div className="flex gap-2">
          <Input
            id="new-person-name"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={fieldError !== undefined}
            aria-describedby={fieldError ? "new-person-name-error" : undefined}
          />
          <Button type="submit" disabled={create.isPending} aria-busy={create.isPending}>
            {create.isPending ? "Adding…" : "Add"}
          </Button>
        </div>
        {fieldError ? (
          <p id="new-person-name-error" className="text-sm text-destructive">
            {fieldError}
          </p>
        ) : null}
      </form>
    </ContentCard>
  );
}
