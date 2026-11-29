// expect: clean
import { createStore } from "zustand";

export function createCounterStore() {
  return createStore<{ count: number }>()(() => ({ count: 0 }));
}
