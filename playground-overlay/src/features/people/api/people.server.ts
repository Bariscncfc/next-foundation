import "server-only";

import { serverApi } from "@/lib/api/server";

import { createPeopleApi } from "./people.api";

/** Server entry point of this feature's endpoints (`API_BASE_URL`, server-only). */
export const peopleServerApi = createPeopleApi(serverApi);
