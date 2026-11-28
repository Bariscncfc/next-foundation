// expect: clean
"use client";

import { useTheme } from "next-themes";

export function CurrentTheme() {
  const { resolvedTheme } = useTheme();
  return <span>{resolvedTheme}</span>;
}
