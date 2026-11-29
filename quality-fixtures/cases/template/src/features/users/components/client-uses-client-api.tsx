// expect: clean
"use client";

import { useState } from "react";

import { clientApi } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { createHttpClient } from "@/lib/api/http-client";

const otherBackend = createHttpClient({ baseUrl: "https://other.example.com" });

export function Reload() {
  const [failed, setFailed] = useState(false);
  const reload = () => {
    clientApi
      .get("/users")
      .then(() => otherBackend.get("/status"))
      .catch((error: unknown) => setFailed(isApiError(error)));
  };
  return (
    <button type="button" onClick={reload}>
      {failed ? "Retry" : "Reload"}
    </button>
  );
}
