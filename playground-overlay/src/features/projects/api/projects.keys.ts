import { scopedQueryKey } from "@/lib/auth/client/query-isolation";
import type { AuthUser } from "@/lib/auth/types";

import type { ProjectListQuery } from "../schemas/project-search-params";

export type ProjectsScope = Pick<AuthUser, "id" | "tenantId"> | null;

// Project data is private to a user and tenant, so every key starts with the P8 scope segment.
// The AuthProvider removes private queries on sign-out or an identity change, and a response for a
// previous identity can never land in the new user's cache.
//   invalidate(projectKeys.lists(scope))   page and cursor lists, not details or owners
//   invalidate(projectKeys.detail(scope, id))
export const projectKeys = {
  all: (scope: ProjectsScope) => scopedQueryKey(scope, "projects"),
  lists: (scope: ProjectsScope) => [...projectKeys.all(scope), "list"] as const,
  pageList: (scope: ProjectsScope, query: ProjectListQuery, simulateFailure = false) =>
    [...projectKeys.lists(scope), "page", query, { simulateFailure }] as const,
  cursorList: (scope: ProjectsScope) => [...projectKeys.lists(scope), "cursor"] as const,
  details: (scope: ProjectsScope) => [...projectKeys.all(scope), "detail"] as const,
  detail: (scope: ProjectsScope, id: string) => [...projectKeys.details(scope), id] as const,
  owners: (scope: ProjectsScope, search: string, limit: number) =>
    [...projectKeys.all(scope), "owners", { search, limit }] as const,
};
