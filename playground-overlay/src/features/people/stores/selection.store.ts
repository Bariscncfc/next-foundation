import { createStore } from "zustand";

// Transient client state of one mounted list: which rows are ticked for a bulk action. It holds
// ids only, never the records (those are server state and stay in the TanStack Query cache). The
// store is created per provider instance (see `selection-store-context.tsx`), so two lists, two
// requests, or two tests never share a selection, and the server can hand it an initial value.

export interface SelectionState {
  selectedIds: readonly string[];
}

export interface SelectionActions {
  toggle: (id: string) => void;
  deselect: (id: string) => void;
  clear: () => void;
  /** Back to the state this instance was created with. */
  reset: () => void;
}

export type SelectionStore = SelectionState & SelectionActions;

export function createSelectionStore(initialState: Partial<SelectionState> = {}) {
  const initial: SelectionState = { selectedIds: initialState.selectedIds ?? [] };

  return createStore<SelectionStore>()((set) => ({
    ...initial,
    toggle: (id) =>
      set((state) => ({
        selectedIds: state.selectedIds.includes(id)
          ? state.selectedIds.filter((selectedId) => selectedId !== id)
          : [...state.selectedIds, id],
      })),
    deselect: (id) =>
      set((state) => ({
        selectedIds: state.selectedIds.filter((selectedId) => selectedId !== id),
      })),
    clear: () => set({ selectedIds: [] }),
    reset: () => set(initial),
  }));
}
