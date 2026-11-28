"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

/**
 * Light, dark, and system themes. next-themes injects a blocking script that applies the stored
 * choice (or the system preference) to <html> before first paint, persists changes in
 * localStorage, and keeps tabs in sync. Server Components passed as `children` stay on the server.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
