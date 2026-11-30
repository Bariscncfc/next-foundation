// expect: no-restricted-imports
import { createStore } from "zustand";

export const brokenTableStore = createStore;
