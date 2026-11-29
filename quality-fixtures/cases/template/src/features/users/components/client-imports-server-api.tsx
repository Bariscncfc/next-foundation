// expect: local/no-server-imports-in-client
"use client";

import { serverApi } from "@/lib/api/server";

export async function loadUsers() {
  return serverApi.get("/users");
}
