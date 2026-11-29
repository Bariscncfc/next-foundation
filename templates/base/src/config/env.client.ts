import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

/** An absolute http(s) URL, or a root-relative path (`/api`) for same-origin requests. */
function isApiBaseUrl(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//") && !/[\\?#]/.test(value);
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}

const clientEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z
    .url({ protocol: /^https?$/, error: "Must be an absolute http(s) URL" })
    .optional(),
  // Public backend URL used by `clientApi`. Optional: the format is validated here, its presence when `clientApi` is first used.
  NEXT_PUBLIC_API_BASE_URL: z
    .string()
    .refine(isApiBaseUrl, {
      error: "Must be an absolute http(s) URL or a root-relative path such as /api",
    })
    .optional(),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

// Reference each variable as a literal `process.env.NEXT_PUBLIC_*` expression:
// Next.js only inlines statically analyzable references into client bundles.
export const clientEnv: ClientEnv = parseEnv(
  clientEnvSchema,
  {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  },
  "client",
);
