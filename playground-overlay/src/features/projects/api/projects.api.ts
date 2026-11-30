import type { HttpClient } from "@/lib/api/types";
import { appendFiles } from "@/lib/forms/files";

import {
  bulkArchiveResultSchema,
  ownerListSchema,
  projectCursorPageSchema,
  projectPageSchema,
  type ProjectPayload,
  projectSchema,
} from "../schemas/project.schema";
import type { ProjectListQuery } from "../schemas/project-search-params";

export const PROJECT_CURSOR_PAGE_SIZE = 8;

export interface ProjectsRequestOptions {
  readonly signal?: AbortSignal;
  /** Showcase only: ask the fixture backend to answer 503. */
  readonly simulateFailure?: boolean;
}

function showcaseHeaders(options: ProjectsRequestOptions): HeadersInit | undefined {
  return options.simulateFailure ? { "x-playground-simulate": "server-error" } : undefined;
}

export function createProjectsApi(client: HttpClient) {
  return {
    list: (query: ProjectListQuery, options: ProjectsRequestOptions = {}) =>
      client.get("/projects", {
        query: {
          page: query.page,
          pageSize: query.pageSize,
          search: query.search || undefined,
          status: query.status,
          priority: query.priority,
          confidential: query.confidential,
          startFrom: query.startFrom,
          startTo: query.startTo,
          sortBy: query.sortBy,
          sortDirection: query.sortDirection,
        },
        schema: projectPageSchema,
        headers: showcaseHeaders(options),
        signal: options.signal,
      }),
    listByCursor: (cursor: string | undefined, { signal }: ProjectsRequestOptions = {}) =>
      client.get("/projects/cursor", {
        query: { cursor, limit: PROJECT_CURSOR_PAGE_SIZE },
        schema: projectCursorPageSchema,
        signal,
      }),
    get: (id: string, { signal }: ProjectsRequestOptions = {}) =>
      client.get(`/projects/${encodeURIComponent(id)}`, { schema: projectSchema, signal }),
    owners: (search: string, limit: number, { signal }: ProjectsRequestOptions = {}) =>
      client.get("/projects/owners", {
        query: { search: search || undefined, limit },
        schema: ownerListSchema,
        signal,
      }),
    create: (payload: ProjectPayload, options: ProjectsRequestOptions = {}) =>
      client.post("/projects", {
        json: payload,
        schema: projectSchema,
        headers: showcaseHeaders(options),
      }),
    update: (id: string, payload: ProjectPayload, options: ProjectsRequestOptions = {}) =>
      client.patch(`/projects/${encodeURIComponent(id)}`, {
        json: payload,
        schema: projectSchema,
        headers: showcaseHeaders(options),
      }),
    remove: (id: string) => client.delete(`/projects/${encodeURIComponent(id)}`, { parse: "none" }),
    bulkArchive: (ids: readonly string[]) =>
      client.post("/projects/bulk-archive", { json: { ids }, schema: bulkArchiveResultSchema }),
    // FormData body: the runtime sets `Content-Type: multipart/form-data; boundary=...` itself.
    // Uploads are never retried automatically (POST) and stop when `signal` aborts.
    uploadAttachments: (
      id: string,
      files: readonly File[],
      { signal }: ProjectsRequestOptions = {},
    ) =>
      client.post(`/projects/${encodeURIComponent(id)}/attachments`, {
        body: appendFiles(new FormData(), "files", files),
        schema: projectSchema,
        signal,
        timeout: 60_000,
      }),
  };
}

export type ProjectsApi = ReturnType<typeof createProjectsApi>;
