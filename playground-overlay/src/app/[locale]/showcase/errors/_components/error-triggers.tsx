"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/errors";

type Failure = "unexpected" | "network" | "forbidden" | undefined;

function createFailure(failure: Exclude<Failure, undefined>): Error {
  switch (failure) {
    case "network":
      return new ApiError({ kind: "network", requestId: "showcase-network-1" });
    case "forbidden":
      return new ApiError({ kind: "http", status: 403, requestId: "showcase-forbidden-1" });
    case "unexpected":
      return new Error("Showcase client failure: token=abc123 must never be displayed");
  }
}

/** Throws during render so the nearest `error.tsx` boundary takes over. */
export function ErrorTriggers() {
  const [failure, setFailure] = useState<Failure>();
  if (failure !== undefined) throw createFailure(failure);

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => setFailure("unexpected")}>
        Unexpected error
      </Button>
      <Button variant="outline" onClick={() => setFailure("network")}>
        Network error (retryable)
      </Button>
      <Button variant="outline" onClick={() => setFailure("forbidden")}>
        Forbidden (not retryable)
      </Button>
    </div>
  );
}
