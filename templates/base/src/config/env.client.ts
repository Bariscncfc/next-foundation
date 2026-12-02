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
  // Canonical origin of the deployed application: absolute metadata, canonical, hreflang, sitemap,
  // and structured data URLs are built from it (never from the request's Host header).
  NEXT_PUBLIC_APP_URL: z
    .string()
    .refine(isOrigin, {
      error: "Must be an http(s) origin without a path, for example https://example.com",
    })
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
