import "server-only";

import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

function isOriginList(value: string): boolean {
  const entries = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length === 0) return false;
  return entries.every((entry) => {
    try {
      const parsed = new URL(entry);
      return (
        /^https?:$/.test(parsed.protocol) &&
        parsed.origin === entry &&
        parsed.username === "" &&
        parsed.password === ""
      );
    } catch {
      return false;
    }
  });
}

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Private backend URL used by `serverApi`. Optional: the format is validated here, its presence when `serverApi` is first used.
  API_BASE_URL: z
    .url({ protocol: /^https?$/, error: "Must be an absolute http(s) URL" })
    .optional(),
  // Optional dedicated authentication backend URL. Falls back to `API_BASE_URL` when omitted.
  AUTH_API_BASE_URL: z
    .url({ protocol: /^https?$/, error: "Must be an absolute http(s) URL" })
    .optional(),
  // Session strategy: "opaque" stores only an opaque backend session handle; "token" encrypts tokens in an HttpOnly cookie.
  AUTH_SESSION_STRATEGY: z.enum(["opaque", "token"]).optional(),
  // Server-only secret (>= 32 chars) used to encrypt "token" session cookies and bind CSRF tokens.
  AUTH_SECRET: z.string().min(32, { error: "Must be at least 32 characters long" }).optional(),
  // Optional comma-separated list of trusted origins (for example "https://example.com") for CSRF verification.
  AUTH_TRUSTED_ORIGINS: z
    .string()
    .refine(isOriginList, {
      error: "Must be a comma-separated list of http(s) origins without paths or credentials",
    })
    .optional(),
  // Opt-in to trust X-Forwarded-Host / X-Forwarded-Proto from a reverse proxy you control.
  AUTH_TRUST_PROXY: z.enum(["true", "false"]).optional(),
  // Where this build runs. Search engine indexing is possible only in "production".
  DEPLOYMENT_ENV: z.enum(["development", "preview", "staging", "production"]).optional(),
  // Explicit indexing decision; "index" takes effect only together with DEPLOYMENT_ENV=production.
  SITE_INDEXING: z.enum(["index", "noindex"]).optional(),
  // Escape hatch strictly for isolated Docker/CI asset build steps; runtime auth operations still validate required fields.
  SKIP_ENV_VALIDATION: z.enum(["true", "false"]).optional(),
  // Optional Sentry DSN for the P14 error reporter. Monitoring works without it (structured logs only).
  // Accepts a normal https URL (including userinfo-style DSNs such as https://key@host/1).
  SENTRY_DSN: z
    .string()
    .refine(
      (value) => {
        try {
          const url = new URL(value);
          return url.protocol === "https:";
        } catch {
          return false;
        }
      },
      { error: "Must be an https Sentry DSN URL" },
    )
    .optional(),
  // Optional Sentry environment tag; falls back to DEPLOYMENT_ENV then NODE_ENV.
  SENTRY_ENVIRONMENT: z.string().min(1).max(64).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function parseServerEnv(): ServerEnv {
  const raw = {
    NODE_ENV: process.env.NODE_ENV,
    API_BASE_URL: process.env.API_BASE_URL,
    AUTH_API_BASE_URL: process.env.AUTH_API_BASE_URL,
    AUTH_SESSION_STRATEGY: process.env.AUTH_SESSION_STRATEGY,
    AUTH_SECRET: process.env.AUTH_SECRET,
    AUTH_TRUSTED_ORIGINS: process.env.AUTH_TRUSTED_ORIGINS,
    AUTH_TRUST_PROXY: process.env.AUTH_TRUST_PROXY,
    DEPLOYMENT_ENV: process.env.DEPLOYMENT_ENV,
    SITE_INDEXING: process.env.SITE_INDEXING,
    SKIP_ENV_VALIDATION: process.env.SKIP_ENV_VALIDATION,
    SENTRY_DSN: process.env.SENTRY_DSN,
    SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT,
  };

  if (process.env.SKIP_ENV_VALIDATION === "true") {
    return {
      NODE_ENV:
        raw.NODE_ENV === "production" || raw.NODE_ENV === "test" ? raw.NODE_ENV : "development",
      SKIP_ENV_VALIDATION: "true",
      SENTRY_DSN: undefined,
      SENTRY_ENVIRONMENT: undefined,
    };
  }

  const parsed = parseEnv(serverEnvSchema, raw, "server");

  // Fail closed when token-based cookie encryption is selected without AUTH_SECRET.
  if (parsed.AUTH_SESSION_STRATEGY === "token" && parsed.AUTH_SECRET === undefined) {
    throw new Error(
      'Invalid server environment variables:\n  - AUTH_SECRET: Required when AUTH_SESSION_STRATEGY is set to "token".\nCompare your environment with .env.example.',
    );
  }

  return parsed;
}

export const serverEnv: ServerEnv = parseServerEnv();
