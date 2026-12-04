import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestContext {
  /** Correlation id for the current request or background task. */
  readonly requestId?: string;
  /** Short operation name for logs (never user input). */
  readonly operation?: string;
  /** Route path or handler name (never raw query strings). */
  readonly route?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Current request context, if any. */
export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

/** Runs `fn` with the given request context visible to the structured logger. */
export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

/** Merges fields into the current context for nested work, or runs with a new context. */
export function runWithMergedRequestContext<T>(patch: RequestContext, fn: () => T): T {
  const current = storage.getStore();
  return storage.run({ ...current, ...patch }, fn);
}
