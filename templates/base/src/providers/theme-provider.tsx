"use client";

import { ThemeProvider as NextThemesProvider, type ThemeProviderProps } from "next-themes";
import { type ReactNode, useSyncExternalStore } from "react";

type ScriptProps = ThemeProviderProps["scriptProps"];

const browserMountScriptProps: ScriptProps = { type: "text/plain" };
const subscribeToNothing = () => () => {};

/**
 * The theme script only runs from server-rendered HTML. When this provider mounts in the browser
 * instead (a locale switch remounts the locale layout; not-found pages render on the client), React
 * would warn about the inert script, so it is rendered as a data block there. Server rendering and
 * hydration use the server snapshot and keep the executable script.
 */
function useThemeScriptProps(): ScriptProps {
  return useSyncExternalStore(
    subscribeToNothing,
    () => browserMountScriptProps,
    () => undefined,
  );
}

/**
 * Light, dark, and system themes. next-themes injects a blocking script that applies the stored
 * choice (or the system preference) to <html> before first paint, persists changes in
 * localStorage, and keeps tabs in sync. Server Components passed as `children` stay on the server.
 */
export function ThemeProvider({ children, nonce }: { children: ReactNode; nonce?: string }) {
  const scriptProps = useThemeScriptProps();

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      // Only set in `nonce` CSP mode: lets the theme script and style run under 'strict-dynamic'.
      nonce={nonce}
      scriptProps={scriptProps}
    >
      {children}
    </NextThemesProvider>
  );
}
