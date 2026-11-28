import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z
    .url({ protocol: /^https?$/, error: "Must be an absolute http(s) URL" })
    .optional(),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

// Reference each variable as a literal `process.env.NEXT_PUBLIC_*` expression:
// Next.js only inlines statically analyzable references into client bundles.
export const clientEnv: ClientEnv = parseEnv(
  clientEnvSchema,
  {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },
  "client",
);
