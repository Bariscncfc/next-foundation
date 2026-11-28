"use client";

import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Default, destructive (async), and failing confirmations, with a counter of handled confirms. */
export function ConfirmDialogDemos() {
  const [openDialog, setOpenDialog] = useState<"default" | "destructive" | "failing" | null>(null);
  const [handled, setHandled] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const close = (open: boolean) => {
    if (!open) setOpenDialog(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => setOpenDialog("default")}>
          Publish changes
        </Button>
        <Button variant="destructive" onClick={() => setOpenDialog("destructive")}>
          Delete project
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setFailure(null);
            setOpenDialog("failing");
          }}
        >
          Archive (fails)
        </Button>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">
        Confirmations handled: <span className="font-medium tabular-nums">{handled}</span>
      </p>

      <ConfirmDialog
        open={openDialog === "default"}
        onOpenChange={close}
        title="Publish changes?"
        description="Your changes become visible to everyone in the workspace."
        confirmLabel="Publish"
        onConfirm={() => {
          setHandled((count) => count + 1);
          toast.success("Changes published");
        }}
      />

      <ConfirmDialog
        open={openDialog === "destructive"}
        onOpenChange={close}
        variant="destructive"
        title="Delete this project?"
        description="This permanently removes the project and its settings. This action cannot be undone."
        confirmLabel="Delete project"
        pendingLabel="Deleting…"
        onConfirm={async () => {
          setHandled((count) => count + 1);
          await wait(1500);
          toast.success("Project deleted");
        }}
        onCancel={() => toast.info("Deletion cancelled")}
      />

      <ConfirmDialog
        open={openDialog === "failing"}
        onOpenChange={close}
        title="Archive this project?"
        description="The demo action rejects after one second; the dialog stays open and shows the error."
        confirmLabel="Archive"
        pendingLabel="Archiving…"
        onConfirm={async () => {
          setHandled((count) => count + 1);
          setFailure(null);
          await wait(1000);
          throw new Error("Demo failure");
        }}
        onError={() => setFailure("The project could not be archived. Please try again.")}
      >
        {failure ? (
          <Alert variant="destructive">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
