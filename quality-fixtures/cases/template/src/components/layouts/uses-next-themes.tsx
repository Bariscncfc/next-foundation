// expect: no-restricted-imports
"use client";

import { useTheme } from "next-themes";

export function LayoutTheme() {
  const { resolvedTheme } = useTheme();
  return <span>{resolvedTheme}</span>;
}
