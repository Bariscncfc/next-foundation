"use client";

import { useState, useTransition } from "react";

import { ContentCard } from "@/components/shared/content/content-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface ProtectedActionOutcome {
  readonly ok: boolean;
  readonly message: string;
  readonly actor?: string;
}

export function ProtectedActionCard({
  action,
}: {
  readonly action: (title: string) => Promise<ProtectedActionOutcome>;
}) {
  const [title, setTitle] = useState("Quarterly security review");
  const [outcome, setOutcome] = useState<ProtectedActionOutcome | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <ContentCard
      as="h2"
      title="Server Action authorization check"
      description="Invokes a Server Action guarded on the server by requirePermission('projects:write'). Even if a viewer bypasses client UI hiding, the server rejects the mutation."
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="milestone-title-input">Milestone title</Label>
          <Input
            id="milestone-title-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={isPending}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={isPending}
            aria-busy={isPending}
            onClick={() => {
              startTransition(async () => {
                const res = await action(title);
                setOutcome(res);
              });
            }}
          >
            {isPending ? "Verifying on server…" : "Run protected Server Action"}
          </Button>
          {outcome ? (
            <Badge variant={outcome.ok ? "default" : "destructive"}>
              {outcome.ok ? "Authorized (200)" : "Rejected (401/403)"}
            </Badge>
          ) : null}
        </div>
        {outcome ? (
          <p className="text-sm text-muted-foreground" data-testid="server-action-outcome">
            {outcome.message}
          </p>
        ) : null}
      </div>
    </ContentCard>
  );
}
