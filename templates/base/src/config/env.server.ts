import "server-only";

import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export const serverEnv: ServerEnv = parseEnv(
  serverEnvSchema,
  {
    NODE_ENV: process.env.NODE_ENV,
  },
  "server",
);
