// expect: clean
import type { SortingState } from "@tanstack/react-table";

import { toBackendSort } from "@/lib/data-table/state";

export function exampleSort(sorting: SortingState) {
  return toBackendSort(sorting, { name: "name", createdAt: "created_at" });
}
