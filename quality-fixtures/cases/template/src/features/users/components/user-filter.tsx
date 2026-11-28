// expect: clean
"use client";

import { useState } from "react";

export function UserFilter() {
  const [query, setQuery] = useState("");
  return (
    <input
      aria-label="Filter users"
      value={query}
      onChange={(event) => {
        setQuery(event.target.value);
      }}
    />
  );
}
