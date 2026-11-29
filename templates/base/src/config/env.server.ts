import "server-only";

import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Private backend URL used by `serverApi`. Optional: the format is validated here, its presence when `serverApi` is first used.
  API_BASE_URL: z
    .url({ protocol: /^https?$/, error: "Must be an absolute http(s) URL" })
    .optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export const serverEnv: ServerEnv = parseEnv(
  serverEnvSchema,
  {
    NODE_ENV: process.env.NODE_ENV,
    API_BASE_URL: process.env.API_BASE_URL,
  },
  "server",
);
