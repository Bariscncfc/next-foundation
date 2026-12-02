// expect: clean
import "server-only";

import { serverEnv } from "@/config/env.server";

export const deployment = serverEnv.DEPLOYMENT_ENV;
