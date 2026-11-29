// expect: clean
import { QueryClient } from "@tanstack/react-query";

import { shouldRetryQuery } from "./retry.ts";

export function createClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: shouldRetryQuery } } });
}
