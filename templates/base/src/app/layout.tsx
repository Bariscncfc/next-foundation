import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { clientEnv } from "@/config/env.client";
import { QueryProvider } from "@/providers/query-provider";
import { ThemeProvider } from "@/providers/theme-provider";

import "@/styles/globals.css";

export const metadata: Metadata = {
  ...(clientEnv.NEXT_PUBLIC_APP_URL && { metadataBase: new URL(clientEnv.NEXT_PUBLIC_APP_URL) }),
  title: {
    default: "Next Foundation",
    template: "%s | Next Foundation",
  },
  description:
    "A server-first Next.js App Router foundation with strict TypeScript and Tailwind CSS.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    // suppressHydrationWarning (this element's own attributes only): next-themes sets the theme
    // class and color-scheme style on <html> before React hydrates, so they differ from the
    // server HTML by design. Mismatches anywhere else still surface as errors.
    <html lang="en" suppressHydrationWarning>
      {/*
        suppressHydrationWarning applies only to this element's own attributes, not its children.
        Browser extensions (for example, ones that inject `cz-shortcut-listen`) modify <body>
        before React hydrates. Mismatches in page content still surface as errors.
      */}
      <body className="min-h-dvh" suppressHydrationWarning>
        <ThemeProvider>
          <QueryProvider>
            <TooltipProvider>{children}</TooltipProvider>
          </QueryProvider>
        </ThemeProvider>
        <Toaster />
      </body>
    </html>
  );
}
