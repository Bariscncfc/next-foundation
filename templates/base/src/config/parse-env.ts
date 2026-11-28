import type { z } from "zod";

type EnvInput = Record<string, string | undefined>;

/**
 * Validates environment input against a Zod schema.
 *
 * Empty strings are treated as unset so that copying `.env.example` verbatim
 * does not fail validation. Error messages list variable names and reasons
 * only; received values are never included because they may be secrets.
 */
export function parseEnv<TSchema extends z.ZodType>(
  schema: TSchema,
  input: EnvInput,
  scope: "server" | "client",
): z.output<TSchema> {
  const normalized = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value === "" ? undefined : value]),
  );

  const result = schema.safeParse(normalized);

  if (result.success) {
    return result.data;
  }

  const details = result.error.issues
    .map((issue) => `  - ${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
    .join("\n");

  throw new Error(
    `Invalid ${scope} environment variables:\n${details}\nCompare your environment with .env.example.`,
  );
}
