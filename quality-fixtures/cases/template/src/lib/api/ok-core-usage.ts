// expect: clean
import type { z } from "zod";

import { isApiError } from "./errors.ts";
import { createHttpClient } from "./http-client.ts";

export function load<TSchema extends z.ZodType>(schema: TSchema) {
  return createHttpClient({ baseUrl: "https://api.example.com" }).get("/x", { schema });
}

export const isFailure = isApiError;
