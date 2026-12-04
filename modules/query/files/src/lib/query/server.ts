import "server-only";

import { cache } from "react";

import { createQueryClient } from "./query-client.ts";

/**
 * The QueryClient of the current server request: every call during one render pass returns the
 * same client, and the next request gets a new one (React `cache`), so nothing is shared between
 * requests or users.
 *
 * Because it is shared inside the request, `dehydrate(client)` ships everything prefetched into it
 * so far, including what a parent layout prefetched. Prefetch only data meant for the browser, mark
 * anything else with `meta: { dehydrate: false }`, or use `createQueryClient()` for a boundary that
 * must contain nothing else.
 */
export const getServerQueryClient = cache(() => createQueryClient());
