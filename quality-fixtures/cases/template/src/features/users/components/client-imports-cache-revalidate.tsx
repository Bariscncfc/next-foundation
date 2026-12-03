// expect: local/no-server-imports-in-client
"use client";

import { revalidateCacheTags } from "@/lib/cache/revalidate.server";

export function RefreshButton() {
  return <button onClick={() => revalidateCacheTags(["users"])}>Refresh</button>;
}
