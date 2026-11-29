import { mutationOptions, type QueryClient } from "@tanstack/react-query";

import type {
  CreatePersonInput,
  Person,
  PersonPage,
  UpdatePersonInput,
} from "../schemas/people.schema";
import type { PeopleApi } from "./people.api";
import { peopleKeys, peopleMutationKeys } from "./people.keys";
import type { PeopleQueries } from "./people.queries";

// Mutation conventions:
//   - Mutations are never retried automatically (QueryClient default).
//   - The functions only talk to the API and the cache. Toasts, redirects, and form state belong to
//     the component that calls `mutate`, so each call site decides what the user sees.
//   - Returning the `invalidateQueries` promise keeps `isPending` true until the affected views
//     were refetched, which also prevents duplicate submissions while the UI is stale. Infinite
//     lists refetch every loaded page one after another, so they refresh in the background instead.
//   - Invalidate when the server decides the result (create: where does the new item sort?).
//     Update the cache directly when the response already is the new state (a rename).
function refreshLists(client: QueryClient) {
  void client.invalidateQueries({ queryKey: peopleKeys.infiniteLists() });
  return client.invalidateQueries({ queryKey: peopleKeys.pageLists() });
}

export function createPeopleMutations(api: PeopleApi, queries: PeopleQueries) {
  return {
    create: () =>
      mutationOptions({
        mutationKey: peopleMutationKeys.create,
        mutationFn: (input: CreatePersonInput) => api.create(input),
        onSuccess: (person, _input, _onMutateResult, { client }) => {
          client.setQueryData(queries.detail(person.id).queryKey, person);
          return refreshLists(client);
        },
      }),

    // Optimistic rename. Concurrency: `scope` runs mutations of the same person one after another.
    // A rollback is an inverse patch of this person only, and only while the cached value is still
    // the optimistic one, so it never overwrites an unrelated person's finished update or a newer
    // optimistic value of the same person. When several updates overlap, the previous value a later
    // one captured can itself be optimistic, so the server stays the authority: the response of each
    // success overwrites the cache and the last settling mutation invalidates. Renames are
    // reversible and non-sensitive; do not use this pattern for deletes, payments, or permission
    // changes.
    update: (id: string) => {
      const detailKey = queries.detail(id).queryKey;
      return mutationOptions({
        mutationKey: peopleMutationKeys.update,
        scope: { id: `person:${id}` },
        mutationFn: (input: UpdatePersonInput) => api.update(id, input),

        onMutate: async (input, { client }) => {
          // Cancel in-flight fetches so a stale response cannot overwrite the optimistic value.
          await client.cancelQueries({ queryKey: detailKey });
          await client.cancelQueries({ queryKey: peopleKeys.pageLists() });

          const previousDetail = client.getQueryData(detailKey);
          // The person as each cached page list holds it now, to revert just that entry.
          const previousInLists = client
            .getQueriesData<PersonPage>({ queryKey: peopleKeys.pageLists() })
            .flatMap(([key, page]) => {
              const person = page?.items.find((item) => item.id === id);
              return person === undefined ? [] : [{ key, person }];
            });

          // Nothing cached means nothing to update (and nothing to roll back).
          if (previousDetail !== undefined) {
            client.setQueryData(detailKey, { ...previousDetail, ...input });
          }
          // Only page lists are touched; infinite lists and other features keep their data.
          client.setQueriesData<PersonPage>({ queryKey: peopleKeys.pageLists() }, (page) =>
            page === undefined
              ? page
              : {
                  ...page,
                  items: page.items.map((person) =>
                    person.id === id ? { ...person, ...input } : person,
                  ),
                },
          );
          return { previousDetail, previousInLists };
        },

        onError: (_error, input, snapshot, { client }) => {
          if (snapshot === undefined) return;
          // Undo this mutation's change only if nothing replaced it since.
          const revert = (current: Person, previous: Person): Person =>
            current.name === input.name ? { ...current, name: previous.name } : current;

          const { previousDetail } = snapshot;
          if (previousDetail !== undefined) {
            client.setQueryData(detailKey, (current) =>
              current === undefined ? current : revert(current, previousDetail),
            );
          }
          for (const { key, person: previous } of snapshot.previousInLists) {
            client.setQueryData<PersonPage>(key, (page) =>
              page === undefined
                ? page
                : {
                    ...page,
                    items: page.items.map((item) =>
                      item.id === id ? revert(item, previous) : item,
                    ),
                  },
            );
          }
        },

        // Reconcile with what the server stored.
        onSuccess: (person, _input, _snapshot, { client }) => {
          client.setQueryData(detailKey, person);
        },

        onSettled: (_person, _error, _input, _snapshot, { client }) => {
          // This mutation counts itself while settling; invalidate once the last one is done.
          if (client.isMutating({ mutationKey: peopleMutationKeys.update }) > 1) return;
          void client.invalidateQueries({ queryKey: peopleKeys.infiniteLists() });
          return Promise.all([
            client.invalidateQueries({ queryKey: detailKey }),
            client.invalidateQueries({ queryKey: peopleKeys.pageLists() }),
          ]);
        },
      });
    },

    // Not optimistic: a delete is irreversible from the user's point of view. The cached detail is
    // marked stale without a refetch (an open detail view would otherwise request a person that no
    // longer exists); use `removeQueries` when no mounted component can still show the entity.
    remove: () =>
      mutationOptions({
        mutationKey: peopleMutationKeys.remove,
        mutationFn: (id: string) => api.remove(id),
        onSuccess: async (_data, id, _snapshot, { client }) => {
          await client.invalidateQueries({ queryKey: peopleKeys.detail(id), refetchType: "none" });
          await refreshLists(client);
        },
      }),
  };
}

export type PeopleMutations = ReturnType<typeof createPeopleMutations>;
