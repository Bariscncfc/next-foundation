import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";

import { type Namespace, pickMessages, rootClientNamespaces } from "@/i18n/messages";

/**
 * Opts a subtree into client-side translations for the given namespaces (a Server Component).
 * Messages are serialized into the page, so list only what Client Components below actually call
 * `useTranslations` with. The root namespaces from the locale layout stay available.
 */
export async function ClientMessagesProvider({
  namespaces,
  children,
}: {
  readonly namespaces: readonly Namespace[];
  readonly children: ReactNode;
}) {
  const messages = await getMessages();
  return (
    <NextIntlClientProvider
      messages={pickMessages(messages, [...rootClientNamespaces, ...namespaces])}
    >
      {children}
    </NextIntlClientProvider>
  );
}
