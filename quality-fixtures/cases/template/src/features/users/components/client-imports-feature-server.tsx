// expect: local/no-server-imports-in-client
"use client";

import { getUsers } from "../server";

export function Loader() {
  return <button type="button" onClick={() => void getUsers()}>Load</button>;
}
