// Storage for Zustand's `persist` middleware that cannot break the application.
//
// Browser storage can be missing (server render, Safari private mode, blocked cookies), full, or
// hold data written by another version or edited by hand. This storage resolves `localStorage`
// lazily on every call, so creating a store on the server is safe, and it turns every failure into
// "nothing stored" or a skipped write instead of an exception thrown from `set()`.
//
// It returns the stored envelope without validating the state: the persisted value is `unknown`
// until the store's `merge` and `migrate` callbacks validate it (use Zod there).
import type { PersistStorage, StorageValue } from "zustand/middleware";

function isStorageValue(value: unknown): value is StorageValue<unknown> {
  return typeof value === "object" && value !== null && "state" in value;
}

function resolveLocalStorage(): Storage | undefined {
  return typeof window === "undefined" ? undefined : window.localStorage;
}

export function createSafeJsonStorage(
  resolveStorage: () => Storage | undefined = resolveLocalStorage,
): PersistStorage<unknown> {
  const storage = (): Storage | undefined => {
    try {
      return resolveStorage();
    } catch {
      return undefined;
    }
  };

  return {
    getItem: (name) => {
      try {
        const raw = storage()?.getItem(name);
        if (raw === null || raw === undefined) return null;
        const parsed: unknown = JSON.parse(raw);
        return isStorageValue(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      try {
        storage()?.setItem(name, JSON.stringify(value));
      } catch {
        // Quota exceeded or storage blocked: the in-memory state stays correct.
      }
    },
    removeItem: (name) => {
      try {
        storage()?.removeItem(name);
      } catch {
        // Nothing to remove if storage is unavailable.
      }
    },
  };
}
