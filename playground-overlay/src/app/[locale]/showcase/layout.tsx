import type { Metadata } from "next";
import type { ReactNode } from "react";

import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { ClientMessagesProvider } from "@/providers/client-messages-provider";

// Playground demonstrations are never indexed. Child pages inherit this `robots` value; one that
// builds its own metadata must pass `noindex: true` to `buildLocalizedMetadata`.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ShowcaseLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  await resolveRequestLocale(params);
  return (
    <ClientMessagesProvider
      namespaces={["navigation", "auth", "forms", "data-table", "validation"]}
    >
      {children}
    </ClientMessagesProvider>
  );
}
