"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function ToastDemo() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        onClick={() =>
          toast.success("Changes saved", { description: "Your profile is up to date." })
        }
      >
        Success
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error("Could not save changes", { description: "Check your connection and retry." })
        }
      >
        Error
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.warning("Storage almost full", { description: "You have used 90% of your quota." })
        }
      >
        Warning
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.info("New version available", { description: "Reload to update." })}
      >
        Info
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast("Message archived", {
            action: { label: "Undo", onClick: () => toast.success("Message restored") },
          })
        }
      >
        With action
      </Button>
    </div>
  );
}
