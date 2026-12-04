import "server-only";

import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  SKIP_ENV_VALIDATION: z.enum(["true", "false"]).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export const serverEnv: ServerEnv =
  process.env.SKIP_ENV_VALIDATION === "true"
    ? {
        NODE_ENV:
          process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test"
            ? process.env.NODE_ENV
            : "development",
        SKIP_ENV_VALIDATION: "true",
      }
    : parseEnv(
        serverEnvSchema,
        { NODE_ENV: process.env.NODE_ENV, SKIP_ENV_VALIDATION: process.env.SKIP_ENV_VALIDATION },
        "server",
      );
