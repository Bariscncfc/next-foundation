// expect: local/no-server-imports-in-client
"use client";

import "server-only";

export function Marker() {
  return null;
}
