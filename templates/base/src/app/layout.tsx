import type { Metadata } from "next";
import type { ReactNode } from "react";

import { clientEnv } from "@/config/env.client";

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
    <html lang="en">
      {/*
        suppressHydrationWarning applies only to this element's own attributes, not its children.
        Browser extensions (for example, ones that inject `cz-shortcut-listen`) modify <body>
        before React hydrates. Mismatches in page content still surface as errors.
      */}
      <body className="min-h-dvh" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
