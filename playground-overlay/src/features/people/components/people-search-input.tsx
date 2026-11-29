"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { Input } from "@/components/ui/input";

const DEBOUNCE_MS = 300;

/**
 * Search box whose committed value lives in the URL. Typing is debounced before `onCommit` runs, so
 * the URL (and the query) change once per pause instead of once per keystroke. A URL change that
 * this input did not cause (Back button, "Clear filters") replaces the text.
 */
export function PeopleSearchInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [seenValue, setSeenValue] = useState(value);
  const [lastSent, setLastSent] = useState(value);
  const commit = useEffectEvent((text: string) => {
    setLastSent(text);
    onCommit(text);
  });

  if (value !== seenValue) {
    setSeenValue(value);
    if (value !== lastSent) setDraft(value);
  }

  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => commit(draft), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, value]);

  return (
    <Input
      type="search"
      aria-label="Search people by name"
      placeholder="Search by name…"
      value={draft}
      maxLength={60}
      onChange={(event) => setDraft(event.target.value)}
      className="sm:max-w-xs"
    />
  );
}
