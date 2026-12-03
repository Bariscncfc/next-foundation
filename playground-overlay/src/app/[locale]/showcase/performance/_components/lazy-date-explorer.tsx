"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// Interaction-gated code splitting: the chunk is requested on click, never during page load.
// `ssr: false` is fine here because nothing is rendered until the user asks for it.
const DateExplorer = dynamic(() => import("./date-explorer").then((m) => m.DateExplorer), {
  ssr: false,
  loading: () => <Skeleton aria-busy="true" className="h-80 w-64" />,
});

export function LazyDateExplorer() {
  const [open, setOpen] = useState(false);
  if (open) return <DateExplorer />;
  return (
    <Button type="button" variant="outline" className="w-fit" onClick={() => setOpen(true)}>
      Load the date explorer
    </Button>
  );
}
