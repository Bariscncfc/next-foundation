import { clientApi } from "@/lib/api/client";

import { createPeopleApi } from "./people.api";
import { createPeopleMutations } from "./people.mutations";
import { createPeopleQueries } from "./people.queries";

/** Browser bindings of this feature (`NEXT_PUBLIC_API_BASE_URL`). */
export const peopleClientApi = createPeopleApi(clientApi);
export const peopleQueries = createPeopleQueries(peopleClientApi);
export const peopleMutations = createPeopleMutations(peopleClientApi, peopleQueries);
