// Feature-scoped Zustand UI store tracking selected private note IDs in the auth showcase.
// Reset automatically on logout or user/tenant switch via `<AuthProvider resetStores={[...]}>`.
import { createStore } from "zustand/vanilla";

export interface NoteSelectionState {
  readonly selectedNoteIds: readonly string[];
}

export interface NoteSelectionActions {
  toggleNote: (id: string) => void;
  clearSelection: () => void;
}

export type NoteSelectionStore = NoteSelectionState & NoteSelectionActions;

export function createNoteSelectionStore() {
  return createStore<NoteSelectionStore>()((set) => ({
    selectedNoteIds: [],
    toggleNote: (id) =>
      set((state) => ({
        selectedNoteIds: state.selectedNoteIds.includes(id)
          ? state.selectedNoteIds.filter((entry) => entry !== id)
          : [...state.selectedNoteIds, id],
      })),
    clearSelection: () => set({ selectedNoteIds: [] }),
  }));
}

let browserNoteSelectionStore: ReturnType<typeof createNoteSelectionStore> | undefined;

export function getNoteSelectionStore() {
  if (typeof window === "undefined") {
    return createNoteSelectionStore();
  }
  browserNoteSelectionStore ??= createNoteSelectionStore();
  return browserNoteSelectionStore;
}
