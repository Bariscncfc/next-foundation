// expect: no-restricted-imports
import { serverEnv } from "@/config/env.server";

export const indexing = serverEnv.SITE_INDEXING;
