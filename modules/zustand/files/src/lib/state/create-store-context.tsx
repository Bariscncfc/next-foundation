"use client";

import { createContext, type ReactNode, useContext, useState } from "react";
import { type StoreApi, useStore } from "zustand";

/**
 * React bindings for a store that must be created per mounted subtree (server-initialized state,
 * one instance per list or dialog, isolation between tests). Use plain `create` for a store that
 * is only read in the browser and never needs server initial state.
 *
 * Each `Provider` creates its own store once; two providers never share state.
 */
export function createStoreContext<TState, TInit = undefined>(
  createStore: (initialState?: TInit) => StoreApi<TState>,
) {
  const StoreContext = createContext<StoreApi<TState> | null>(null);

  function Provider({ children, initialState }: { children: ReactNode; initialState?: TInit }) {
    const [store] = useState(() => createStore(initialState));
    return <StoreContext value={store}>{children}</StoreContext>;
  }

  function useStoreApi(): StoreApi<TState> {
    const store = useContext(StoreContext);
    if (store === null) throw new Error("This store hook must be used inside its Provider.");
    return store;
  }

  /** Subscribe to a slice. Select single fields or actions; use `useShallow` for an object. */
  function useScopedStore<TSelected>(selector: (state: TState) => TSelected): TSelected {
    return useStore(useStoreApi(), selector);
  }

  return { Provider, useScopedStore, useStoreApi };
}
