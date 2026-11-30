"use client";

import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/utils/cn";

export interface DataTableSearchProps {
  /** The committed value (usually from the URL). */
  readonly value: string;
  /** Called with the trimmed text after `debounceMs` of inactivity, or immediately on Enter. */
  readonly onValueChange: (value: string) => void;
  readonly label?: string;
  readonly placeholder?: string;
  readonly debounceMs?: number;
  readonly maxLength?: number;
  readonly className?: string;
}

// The input keeps a local draft so typing stays responsive while the committed value (and the
// request it drives) updates only after a pause. When the committed value changes from outside, such
// as Back/Forward or a "reset filters" action, the draft follows it.
export function DataTableSearch({
  value,
  onValueChange,
  label = "Search",
  placeholder = "Search…",
  debounceMs = 300,
  maxLength = 100,
  className,
}: DataTableSearchProps) {
  const [draft, setDraft] = useState(value);
  const [committed, setCommitted] = useState(value);
  const [lastEmitted, setLastEmitted] = useState(value);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  if (value !== committed) {
    setCommitted(value);
    if (value !== lastEmitted) {
      setDraft(value);
      setLastEmitted(value);
    }
  }

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const emit = (next: string) => {
    clearTimeout(timerRef.current);
    const trimmed = next.trim();
    setLastEmitted(trimmed);
    if (trimmed !== value) onValueChange(trimmed);
  };

  return (
    <div className={cn("relative w-full sm:w-64", className)}>
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        maxLength={maxLength}
        value={draft}
        className="pl-8"
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => emit(next), debounceMs);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            emit(draft);
          }
        }}
      />
    </div>
  );
}
