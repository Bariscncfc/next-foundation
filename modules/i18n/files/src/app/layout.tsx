import type { ReactNode } from "react";

// The document (`<html lang dir>`) is rendered by `[locale]/layout.tsx`, which knows the locale.
// This pass-through layout exists because the root `not-found.tsx` requires a root layout.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return children;
}
