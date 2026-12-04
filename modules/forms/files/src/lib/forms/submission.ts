// Submission helpers that do not depend on React.

/**
 * Wraps an async operation so that calling it again while a call is pending returns the pending
 * promise instead of starting a second operation. Use it for submit handlers that can be triggered
 * twice before React re-renders a disabled button (double click, Enter key repeat).
 */
export function singleFlight<TArgs extends unknown[], TResult>(
  operation: (...args: TArgs) => Promise<TResult>,
): (...args: TArgs) => Promise<TResult> {
  let pending: Promise<TResult> | undefined;
  return (...args: TArgs) => {
    if (pending !== undefined) return pending;
    const current = operation(...args).finally(() => {
      if (pending === current) pending = undefined;
    });
    pending = current;
    return current;
  };
}

/** The `beforeunload` registration surface of `window`. */
export interface BeforeUnloadTarget {
  addEventListener(type: "beforeunload", listener: (event: BeforeUnloadEvent) => void): void;
  removeEventListener(type: "beforeunload", listener: (event: BeforeUnloadEvent) => void): void;
}

/**
 * Registers a `beforeunload` prompt only between `enable()` and `disable()`. A permanent listener
 * would disable the browser's back-forward cache and prompt even without unsaved changes.
 */
export function createBeforeUnloadGuard(target: BeforeUnloadTarget) {
  let enabled = false;
  const listener = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // Legacy browsers only show the prompt when `returnValue` is set.
    event.returnValue = true;
  };
  return {
    enable() {
      if (enabled) return;
      target.addEventListener("beforeunload", listener);
      enabled = true;
    },
    disable() {
      if (!enabled) return;
      target.removeEventListener("beforeunload", listener);
      enabled = false;
    },
    get enabled() {
      return enabled;
    },
  };
}
