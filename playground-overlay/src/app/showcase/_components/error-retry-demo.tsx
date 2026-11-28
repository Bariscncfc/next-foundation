"use client";

import { CircleCheckIcon } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/feedback/empty-state";
import { ErrorState } from "@/components/shared/feedback/error-state";
import { Button } from "@/components/ui/button";

/** ErrorState with a retry callback, which requires a Client Component. */
export function ErrorRetryDemo() {
  const [failed, setFailed] = useState(true);

  if (!failed) {
    return (
      <EmptyState
        as="h3"
        icon={<CircleCheckIcon />}
        title="Loaded"
        description="Retry succeeded."
        action={
          <Button variant="outline" onClick={() => setFailed(true)}>
            Fail again
          </Button>
        }
      />
    );
  }

  return (
    <ErrorState
      as="h3"
      title="Couldn't load the activity feed"
      reference="demo-digest-1234"
      onRetry={() => setFailed(false)}
    />
  );
}
