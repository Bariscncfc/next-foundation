// Security header and Content Security Policy settings. Read by `next.config.ts` (headers sent on
// every response), the Proxy (per-request nonce policy), and the root layout. They live here and
// not in `env.server.ts` because `next.config.ts` cannot import `server-only` modules. Nothing here
// is secret. Headers are resolved when the application is built: rebuild after changing them.
import { z } from "zod";

import { parseEnv } from "./parse-env";

/** CSP fetch directives that accept additional origins from `additionalSources`. */
export type CspSourceDirective =
  "connect-src" | "font-src" | "frame-src" | "img-src" | "media-src" | "script-src" | "style-src";

export type CspMode = "static" | "nonce";

export interface SecurityConfig {
  /**
   * `static` (default): one policy for every route, compatible with static rendering and CDN
   * caching; inline scripts are allowed because prerendered HTML cannot carry per-request nonces.
   * `nonce`: a fresh nonce per request with `'strict-dynamic'` and no inline script allowance;
   * every page renders dynamically.
   */
  readonly cspMode: CspMode;
  /** Sends `Content-Security-Policy-Report-Only` instead of enforcing the policy (rollout). */
  readonly reportOnly: boolean;
  /** Where browsers send violation reports (`report-uri` and `report-to`). */
  readonly reportUri: string | undefined;
  readonly isDevelopment: boolean;
  /**
   * A production build served from an `https` `NEXT_PUBLIC_APP_URL`. Enables HSTS and
   * `upgrade-insecure-requests`, which would break plain-HTTP local servers.
   */
  readonly https: boolean;
  /** Exact origins added to individual directives. Wildcards and unsafe keywords are rejected. */
  readonly additionalSources: Readonly<Partial<Record<CspSourceDirective, readonly string[]>>>;
  readonly hsts: {
    readonly maxAgeSeconds: number;
    /** Only enable once every subdomain is served over HTTPS. */
    readonly includeSubDomains: boolean;
    /** Only enable after submitting the domain to https://hstspreload.org. */
    readonly preload: boolean;
  };
}

/**
 * Origins this application loads resources from, per directive. Add exact origins only, for
 * example `"img-src": ["https://images.example.com"]`. The origin of an absolute
 * `NEXT_PUBLIC_API_BASE_URL` is added to `connect-src` automatically when set.
 */
const additionalSources: SecurityConfig["additionalSources"] = {};

/** A root-relative path or an absolute https URL (http only for localhost). */
function isReportUri(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//") && !/[\s;,\\]/.test(value);
  try {
    const url = new URL(value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return (
      (url.protocol === "https:" || (url.protocol === "http:" && local)) &&
      url.username === "" &&
      url.password === "" &&
      !/[\s;,]/.test(value)
    );
  } catch {
    return false;
  }
}

const securityEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CSP_MODE: z.enum(["static", "nonce"]).default("static"),
  CSP_REPORT_ONLY: z.enum(["true", "false"]).default("false"),
  CSP_REPORT_URI: z
    .string()
    .refine(isReportUri, {
      error: "Must be a root-relative path or an absolute https URL without credentials",
    })
    .optional(),
  // Validated in env.client.ts; only their origins are used here.
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  NEXT_PUBLIC_API_BASE_URL: z.string().optional(),
});

function httpOrigin(value: string | undefined): URL | undefined {
  if (value === undefined) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Resolves the security configuration from environment input. Pure, for tests. */
export function resolveSecurityConfig(
  input: Readonly<Record<string, string | undefined>>,
): SecurityConfig {
  const env = parseEnv(securityEnvSchema, input, "server");
  const appUrl = httpOrigin(env.NEXT_PUBLIC_APP_URL);
  const apiUrl = httpOrigin(env.NEXT_PUBLIC_API_BASE_URL);
  const connect = [...(additionalSources["connect-src"] ?? [])];
  if (apiUrl !== undefined && apiUrl.origin !== appUrl?.origin) connect.push(apiUrl.origin);

  return {
    cspMode: env.CSP_MODE,
    reportOnly: env.CSP_REPORT_ONLY === "true",
    reportUri: env.CSP_REPORT_URI,
    isDevelopment: env.NODE_ENV === "development",
    https: env.NODE_ENV === "production" && appUrl?.protocol === "https:",
    additionalSources: { ...additionalSources, "connect-src": connect },
    hsts: { maxAgeSeconds: 31_536_000, includeSubDomains: false, preload: false },
  };
}

export const securityConfig: SecurityConfig = resolveSecurityConfig({
  NODE_ENV: process.env.NODE_ENV,
  CSP_MODE: process.env.CSP_MODE,
  CSP_REPORT_ONLY: process.env.CSP_REPORT_ONLY,
  CSP_REPORT_URI: process.env.CSP_REPORT_URI,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
});
