// expect: clean
import "server-only";

import { serverApi } from "@/lib/api/server";

export function listUsers(signal?: AbortSignal) {
  return serverApi.get<{ id: string }[]>("/users", { next: { revalidate: 60, tags: ["users"] }, signal });
}
