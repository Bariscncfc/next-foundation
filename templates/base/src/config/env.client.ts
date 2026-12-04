import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

/** An http(s) origin such as `https://example.com`: no path, query, fragment, or credentials. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      /^https?:$/.test(url.protocol) &&
      url.username === "" &&
      url.password === "" &&
      `${url.origin}/` === url.href.replace(/\/?$/, "/")
    );
  } catch {
    return false;
  }
}

const clientEnvSchema = z.object({
  // Trusted origin of the deployed application (never inferred from request headers).
  NEXT_PUBLIC_APP_URL: z
    .string()
    .refine(isOrigin, {
      error: "Must be an http(s) origin without a path, for example https://example.com",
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
  },
  "client",
);
