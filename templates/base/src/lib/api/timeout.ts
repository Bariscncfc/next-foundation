// Operation deadline and cancellation.
//
// One scope exists per operation (one `api.get(...)` call, including its retries and the reading
// of the response body). It owns a single `AbortController` whose signal is passed to `fetch`, so a
// timeout or cancellation aborts the underlying request instead of merely ignoring its result.
// It deliberately avoids `AbortSignal.any` and `AbortSignal.timeout`: it must distinguish a timeout
// from a caller cancellation and work in every browser Next.js supports.

export type AbortCause = "timeout" | "cancelled";

export interface OperationScope {
  /** Aborts when the deadline passes or the external signal aborts. */
  readonly signal: AbortSignal;
  /** Why the scope aborted, if it did. */
  readonly abortCause: AbortCause | undefined;
  /** Milliseconds left until the deadline; `undefined` without a deadline. */
  readonly remainingMs: number | undefined;
  /** Stops the deadline timer but keeps forwarding external cancellation (for raw responses). */
  stopTimer(): void;
  /** Clears the timer and removes the listener on the external signal. */
  dispose(): void;
}

export interface OperationScopeOptions {
  readonly timeoutMs: number | undefined;
  readonly signal: AbortSignal | undefined;
}

export function createOperationScope(options: OperationScopeOptions): OperationScope {
  const controller = new AbortController();
  const startedAt = Date.now();
  let cause: AbortCause | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = options.timeoutMs !== undefined;

  const abort = (nextCause: AbortCause, reason: unknown) => {
    if (cause !== undefined) return;
    cause = nextCause;
    controller.abort(reason);
  };

  const external = options.signal;
  const onExternalAbort = () => {
    abort("cancelled", external?.reason);
  };

  if (external?.aborted) {
    onExternalAbort();
  } else {
    external?.addEventListener("abort", onExternalAbort, { once: true });
    if (options.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        abort("timeout", new DOMException("The operation timed out.", "TimeoutError"));
      }, options.timeoutMs);
    }
  }

  const stopTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    deadline = false;
  };

  return {
    signal: controller.signal,
    get abortCause() {
      return cause;
    },
    get remainingMs() {
      if (!deadline || options.timeoutMs === undefined) return undefined;
      return Math.max(0, options.timeoutMs - (Date.now() - startedAt));
    },
    stopTimer,
    dispose() {
      stopTimer();
      external?.removeEventListener("abort", onExternalAbort);
    },
  };
}

function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}

/** Resolves after `ms`, or rejects as soon as `signal` aborts. Timer and listener are cleaned up. */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Settles with `promise`, or rejects as soon as `signal` aborts. The signal already cancels a
 * cooperative `fetch`; this additionally frees the caller when a fetch implementation ignores it.
 * It never replaces cancelling the request: the signal is always passed to `fetch` as well.
 */
export function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      // The promise may still reject later: mark it handled.
      promise.catch(() => undefined);
      reject(abortError());
      return;
    }
    const onAbort = () => {
      promise.catch(() => undefined);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error instanceof Error ? error : new Error("Request failed", { cause: error }));
      },
    );
  });
}

export function isAbortError(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    (value.name === "AbortError" || value.name === "TimeoutError")
  );
}
