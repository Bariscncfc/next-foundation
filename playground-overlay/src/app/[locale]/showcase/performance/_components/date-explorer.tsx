"use client";

import { useState } from "react";

import { Calendar } from "@/components/ui/calendar";

/** Deliberately heavy for the demo: react-day-picker is downloaded only when this renders. */
export function DateExplorer() {
  const [selected, setSelected] = useState<Date | undefined>();
  return (
    <div className="flex flex-col gap-2">
      <Calendar
        mode="single"
        selected={selected}
        onSelect={setSelected}
        className="rounded-md border"
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {selected ? `Selected ${selected.toDateString()}` : "No date selected"}
      </p>
    </div>
  );
}
