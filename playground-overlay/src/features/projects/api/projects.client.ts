import { clientApi } from "@/lib/api/client";

import { createProjectsApi } from "./projects.api";
import { createProjectMutations } from "./projects.mutations";
import { createProjectQueries } from "./projects.queries";

/** Browser bindings of this feature (`NEXT_PUBLIC_API_BASE_URL`). */
export const projectsClientApi = createProjectsApi(clientApi);
export const projectQueries = createProjectQueries(projectsClientApi);
export const projectMutations = createProjectMutations(projectsClientApi, projectQueries);
