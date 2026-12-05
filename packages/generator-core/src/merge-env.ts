import type { ModuleEnvVar, ModuleManifest } from "./manifest.js";

export type EnvMergeResult = {
  serverSource: string;
  clientSource: string;
  envExample: string;
};

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function uniqueEnvVars(manifests: readonly ModuleManifest[]): ModuleEnvVar[] {
  const byKey = new Map<string, ModuleEnvVar>();
  for (const manifest of manifests) {
    for (const envVar of manifest.envVars) {
      const existing = byKey.get(envVar.key);
      if (existing !== undefined) {
        if (
          existing.scope !== envVar.scope ||
          existing.zodExpression !== envVar.zodExpression ||
          existing.required !== envVar.required
        ) {
          throw new Error(
            `Incompatible env var "${envVar.key}" declared by multiple modules (conflicting schema)`,
          );
        }
        continue;
      }
      byKey.set(envVar.key, envVar);
    }
  }
  return [...byKey.values()].sort((a, b) => compareKeys(a.key, b.key));
}

function needsOriginListHelper(vars: readonly ModuleEnvVar[]): boolean {
  return vars.some((entry) => entry.key === "AUTH_TRUSTED_ORIGINS");
}

function needsApiBaseHelper(vars: readonly ModuleEnvVar[]): boolean {
  return vars.some((entry) => entry.key === "NEXT_PUBLIC_API_BASE_URL");
}

function needsSentryHelper(vars: readonly ModuleEnvVar[]): boolean {
  return vars.some((entry) => entry.key === "SENTRY_DSN");
}

function fieldLine(envVar: ModuleEnvVar): string {
  // Prefer curated, Prettier-stable expressions for validators that need shared helpers.
  if (envVar.key === "AUTH_TRUSTED_ORIGINS") {
    return `  ${envVar.key}: z
    .string()
    .refine(isOriginList, {
      error: "Must be a comma-separated list of http(s) origins without paths or credentials",
    })
    .optional(),`;
  }
  if (envVar.key === "NEXT_PUBLIC_APP_URL") {
    return `  ${envVar.key}: z
    .string()
    .refine(isOrigin, {
      error: "Must be an http(s) origin without a path, for example https://example.com",
    })
    .optional(),`;
  }
  if (envVar.key === "NEXT_PUBLIC_API_BASE_URL") {
    return `  ${envVar.key}: z
    .string()
    .refine(isApiBaseUrl, {
      error: "Must be an absolute http(s) URL or a root-relative path such as /api",
    })
    .optional(),`;
  }
  if (envVar.key === "NEXT_PUBLIC_WEB_VITALS_ENDPOINT") {
    return `  ${envVar.key}: z
    .string()
    .refine(isVitalsEndpoint, {
      error: "Must be a root-relative path or an absolute https URL without credentials",
    })
    .optional(),`;
  }
  if (envVar.key === "SENTRY_DSN") {
    return `  ${envVar.key}: z
    .string()
    .refine(isSentryDsn, { error: "Must be an https Sentry DSN URL" })
    .optional(),`;
  }
  if (envVar.key === "API_BASE_URL" || envVar.key === "AUTH_API_BASE_URL") {
    return `  ${envVar.key}: z
    .url({ protocol: /^https?$/, error: "Must be an absolute http(s) URL" })
    .optional(),`;
  }
  return `  ${envVar.key}: ${envVar.zodExpression},`;
}

function buildServerSource(serverVars: readonly ModuleEnvVar[]): string {
  const hasAuthSecret = serverVars.some((entry) => entry.key === "AUTH_SECRET");
  const hasAuthStrategy = serverVars.some((entry) => entry.key === "AUTH_SESSION_STRATEGY");
  const helpers: string[] = [];
  if (needsOriginListHelper(serverVars)) {
    helpers.push(`function isOriginList(value: string): boolean {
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
}`);
  }
  if (needsSentryHelper(serverVars)) {
    helpers.push(`function isSentryDsn(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}`);
  }

  const fields = [
    `  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),`,
    `  SKIP_ENV_VALIDATION: z.enum(["true", "false"]).optional(),`,
    ...serverVars.map(fieldLine),
  ].join("\n");

  const rawEntries = [
    `    NODE_ENV: process.env.NODE_ENV,`,
    `    SKIP_ENV_VALIDATION: process.env.SKIP_ENV_VALIDATION,`,
    ...serverVars.map((entry) => `    ${entry.key}: process.env.${entry.key},`),
  ].join("\n");

  const skipReturnFields = [
    `      NODE_ENV:`,
    `        raw.NODE_ENV === "production" || raw.NODE_ENV === "test" ? raw.NODE_ENV : "development",`,
    `      SKIP_ENV_VALIDATION: "true" as const,`,
    ...serverVars
      .filter((entry) => entry.key === "SENTRY_DSN" || entry.key === "SENTRY_ENVIRONMENT")
      .map((entry) => `      ${entry.key}: undefined,`),
  ].join("\n");

  const authGuard =
    hasAuthSecret && hasAuthStrategy
      ? `
  if (parsed.AUTH_SESSION_STRATEGY === "token" && parsed.AUTH_SECRET === undefined) {
    throw new Error(
      'Invalid server environment variables:\\n  - AUTH_SECRET: Required when AUTH_SESSION_STRATEGY is set to "token".\\nCompare your environment with .env.example.',
    );
  }
`
      : "";

  return `import "server-only";

import { z } from "zod";

import { parseEnv } from "@/config/parse-env";
${helpers.length > 0 ? `\n${helpers.join("\n\n")}\n` : ""}
const serverEnvSchema = z.object({
${fields}
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function parseServerEnv(): ServerEnv {
  const raw = {
${rawEntries}
  };

  if (process.env.SKIP_ENV_VALIDATION === "true") {
    return {
${skipReturnFields}
    };
  }

  const parsed = parseEnv(serverEnvSchema, raw, "server");
${authGuard}
  return parsed;
}

export const serverEnv: ServerEnv = parseServerEnv();
`;
}

function buildClientSource(clientVars: readonly ModuleEnvVar[]): string {
  // Base always exposes NEXT_PUBLIC_APP_URL; ensure it is present even without seo.
  const ensured = [...clientVars];
  if (!ensured.some((entry) => entry.key === "NEXT_PUBLIC_APP_URL")) {
    ensured.unshift({
      key: "NEXT_PUBLIC_APP_URL",
      scope: "client",
      zodExpression:
        'z.string().refine(isOrigin, { error: "Must be an http(s) origin without a path, for example https://example.com" }).optional()',
      exampleValue: "",
      description: "Trusted origin of the deployed application.",
      required: false,
    });
  }
  ensured.sort((a, b) => compareKeys(a.key, b.key));

  const helpers: string[] = [
    `/** An http(s) origin such as \`https://example.com\`: no path, query, fragment, or credentials. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      /^https?:$/.test(url.protocol) &&
      url.username === "" &&
      url.password === "" &&
      \`\${url.origin}/\` === url.href.replace(/\\/?$/, "/")
    );
  } catch {
    return false;
  }
}`,
  ];
  if (needsApiBaseHelper(ensured)) {
    helpers.push(`/** An absolute http(s) URL, or a root-relative path (\`/api\`) for same-origin requests. */
function isApiBaseUrl(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//") && !/[\\\\?#]/.test(value);
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
}`);
  }
  if (ensured.some((entry) => entry.key === "NEXT_PUBLIC_WEB_VITALS_ENDPOINT")) {
    helpers.push(`function isVitalsEndpoint(value: string): boolean {
  if (value.startsWith("/")) return !value.startsWith("//") && !/[\\\\?#]/.test(value);
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.username === "" && url.password === "";
  } catch {
    return false;
  }
}`);
  }

  const fields = ensured.map(fieldLine).join("\n");
  const rawEntries = ensured
    .map((entry) => `    ${entry.key}: process.env.${entry.key},`)
    .join("\n");

  return `import { z } from "zod";

import { parseEnv } from "@/config/parse-env";

${helpers.join("\n\n")}

const clientEnvSchema = z.object({
${fields}
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

// Reference each variable as a literal \`process.env.NEXT_PUBLIC_*\` expression:
// Next.js only inlines statically analyzable references into client bundles.
export const clientEnv: ClientEnv = parseEnv(
  clientEnvSchema,
  {
${rawEntries}
  },
  "client",
);
`;
}

function buildEnvExample(vars: readonly ModuleEnvVar[]): string {
  const lines = [
    "# Environment variable contract for this application.",
    "#",
    "# Copy this file to `.env.local` for local overrides. `.env.local` is ignored",
    "# by Git; never commit real values. Variables below are optional unless noted.",
    "#",
    "# Server-only variables are validated in `src/config/env.server.ts`.",
    "# Public variables are validated in `src/config/env.client.ts`.",
    "# CSP settings are validated in `src/config/security.ts` (base template).",
    "",
    "# --- Server-only -------------------------------------------------------------",
    "",
    "# Use the same CSP settings for build and start. Static mode preserves prerendering;",
    "# nonce mode renders each request dynamically and sets a fresh script nonce.",
    "CSP_MODE=",
    "CSP_REPORT_ONLY=",
    "CSP_REPORT_URI=",
    "",
    "# Set true only for isolated build steps that cannot supply server configuration.",
    "SKIP_ENV_VALIDATION=",
    "",
  ];

  const server = vars.filter((entry) => entry.scope === "server");
  const client = vars.filter((entry) => entry.scope === "client");

  for (const entry of server) {
    lines.push(`# ${entry.description}`);
    if (entry.exampleValue) lines.push(`# Example: ${entry.exampleValue}`);
    lines.push(`${entry.key}=`);
    lines.push("");
  }

  lines.push("# --- Public (NEXT_PUBLIC_*) -----------------------------------------------", "");
  // Always document APP_URL
  if (!client.some((entry) => entry.key === "NEXT_PUBLIC_APP_URL")) {
    lines.push(
      "# Trusted origin of the deployed application (never inferred from request headers).",
    );
    lines.push("NEXT_PUBLIC_APP_URL=");
    lines.push("");
  }
  for (const entry of client) {
    lines.push(`# ${entry.description}`);
    if (entry.exampleValue) lines.push(`# Example: ${entry.exampleValue}`);
    lines.push(`${entry.key}=`);
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/** Deterministically merge module env declarations into env schemas and `.env.example`. */
export function mergeEnvFromModules(manifests: readonly ModuleManifest[]): EnvMergeResult {
  const vars = uniqueEnvVars(manifests);
  const serverVars = vars.filter((entry) => entry.scope === "server");
  const clientVars = vars.filter((entry) => entry.scope === "client");
  return {
    serverSource: buildServerSource(serverVars),
    clientSource: buildClientSource(clientVars),
    envExample: buildEnvExample(vars),
  };
}
