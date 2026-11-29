// expect: no-restricted-imports
import { serverEnv } from "@/config/env.server";

export const nodeEnv = serverEnv.NODE_ENV;
