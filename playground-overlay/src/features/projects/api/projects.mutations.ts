import { mutationOptions } from "@tanstack/react-query";

import type { ProjectPayload } from "../schemas/project.schema";
import type { ProjectsApi } from "./projects.api";
import { projectKeys, type ProjectsScope } from "./projects.keys";
import type { ProjectQueries } from "./projects.queries";

// P7 mutation conventions apply: no automatic retry (QueryClient default), no toasts or redirects
// here (the calling component decides), and the returned invalidation promise keeps `isPending`
// true until the affected lists refetched. Invalidation is targeted: lists and the touched detail,
// never the owners lookup or other features.
export function createProjectMutations(api: ProjectsApi, queries: ProjectQueries) {
  return {
    create: (scope: ProjectsScope) =>
      mutationOptions({
        mutationKey: ["projects", "create"],
        mutationFn: (input: { payload: ProjectPayload; simulateFailure?: boolean }) =>
          api.create(input.payload, { simulateFailure: input.simulateFailure }),
        onSuccess: (project, _input, _context, { client }) => {
          client.setQueryData(queries.detail(scope, project.id).queryKey, project);
          return client.invalidateQueries({ queryKey: projectKeys.lists(scope) });
        },
      }),

    update: (scope: ProjectsScope, id: string) =>
      mutationOptions({
        mutationKey: ["projects", "update"],
        scope: { id: `project:${id}` },
        mutationFn: (input: { payload: ProjectPayload; simulateFailure?: boolean }) =>
          api.update(id, input.payload, { simulateFailure: input.simulateFailure }),
        onSuccess: (project, _input, _context, { client }) => {
          client.setQueryData(queries.detail(scope, id).queryKey, project);
          return client.invalidateQueries({ queryKey: projectKeys.lists(scope) });
        },
      }),

    remove: (scope: ProjectsScope) =>
      mutationOptions({
        mutationKey: ["projects", "remove"],
        mutationFn: (id: string) => api.remove(id),
        onSuccess: async (_data, id, _context, { client }) => {
          client.removeQueries({ queryKey: projectKeys.detail(scope, id) });
          await client.invalidateQueries({ queryKey: projectKeys.lists(scope) });
        },
      }),

    bulkArchive: (scope: ProjectsScope) =>
      mutationOptions({
        mutationKey: ["projects", "bulk-archive"],
        mutationFn: (ids: readonly string[]) => api.bulkArchive(ids),
        onSuccess: async (result, _ids, _context, { client }) => {
          await Promise.all([
            client.invalidateQueries({ queryKey: projectKeys.lists(scope) }),
            ...result.archived.map((id) =>
              client.invalidateQueries({
                queryKey: projectKeys.detail(scope, id),
                refetchType: "none",
              }),
            ),
          ]);
        },
      }),

    // The selected files stay in the form until this succeeds; the response lists what the server
    // stored. Cancelling aborts the request (`signal`); a cancelled upload is not an error to show.
    uploadAttachments: (scope: ProjectsScope, id: string) =>
      mutationOptions({
        mutationKey: ["projects", "attachments"],
        scope: { id: `project:${id}` },
        mutationFn: (input: { files: readonly File[]; signal: AbortSignal }) =>
          api.uploadAttachments(id, input.files, { signal: input.signal }),
        onSuccess: (project, _input, _context, { client }) => {
          client.setQueryData(queries.detail(scope, id).queryKey, project);
          return client.invalidateQueries({ queryKey: projectKeys.lists(scope) });
        },
      }),
  };
}

export type ProjectMutations = ReturnType<typeof createProjectMutations>;
