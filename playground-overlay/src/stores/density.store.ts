"use client";

import { useEffect } from "react";
import { z } from "zod";
import { createStore, useStore } from "zustand";
import { persist } from "zustand/middleware";

import { createSafeJsonStorage } from "@/lib/state/safe-storage";

// A browser-only preference store. It is global (one preference per browser) and persisted, and it
// is created lazily by `getDensityStore()`: on the server every call returns a throw-away store
// with the default state, so no module-level mutable store exists there and nothing can leak
// between requests. State is read from `localStorage` after hydration (`skipHydration` plus
// `useDensityRehydration`), so the first browser render equals the server HTML.
//
// Persisted: the `density` field only (`partialize`), as `{ state: { density }, version: 1 }`.
// Invalid, tampered, or unavailable data falls back to the default. When the persisted shape
// changes, increase the version and handle the old versions in `migrate` (the current code has
// only version 1, so any other version is discarded).

export const densitySchema = z.enum(["comfortable", "compact"]);
export type Density = z.output<typeof densitySchema>;

const persistedDensitySchema = z.object({ density: densitySchema });

export const DENSITY_STORAGE_KEY = "nf-density";
export const DENSITY_STORAGE_VERSION = 1;

interface DensityState {
  density: Density;
}

interface DensityActions {
  setDensity: (density: Density) => void;
  reset: () => void;
}

export type DensityStore = DensityState & DensityActions;

const initialState: DensityState = { density: "comfortable" };

export function createDensityStore(storage = createSafeJsonStorage()) {
  return createStore<DensityStore>()(
    persist(
      (set) => ({
        ...initialState,
        setDensity: (density) => set({ density }),
        reset: () => set(initialState),
      }),
      {
        name: DENSITY_STORAGE_KEY,
        version: DENSITY_STORAGE_VERSION,
        storage,
        skipHydration: true,
        partialize: (state): unknown => ({ density: state.density }),
        migrate: () => undefined,
        merge: (persisted, current) => {
          const parsed = persistedDensitySchema.safeParse(persisted);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}

let browserStore: ReturnType<typeof createDensityStore> | undefined;

export function getDensityStore(): ReturnType<typeof createDensityStore> {
  if (typeof window === "undefined") return createDensityStore();
  browserStore ??= createDensityStore();
  return browserStore;
}

/** Subscribe to a slice of the preference. Select single fields or actions, not the whole store. */
export function useDensityStore<TSelected>(selector: (state: DensityStore) => TSelected) {
  return useStore(getDensityStore(), selector);
}

/** Call once in the top-most client component that reads the preference. */
export function useDensityRehydration() {
  useEffect(() => {
    void getDensityStore().persist.rehydrate();
  }, []);
}
