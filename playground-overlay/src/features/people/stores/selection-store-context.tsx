"use client";

import { createStoreContext } from "@/lib/state/create-store-context";

import { createSelectionStore } from "./selection.store";

export const {
  Provider: SelectionStoreProvider,
  useScopedStore: useSelectionStore,
  useStoreApi: useSelectionStoreApi,
} = createStoreContext(createSelectionStore);
