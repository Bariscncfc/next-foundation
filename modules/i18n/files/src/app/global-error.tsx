"use client";

import { usePathname } from "next/navigation";

import { getLocaleDirection } from "@/i18n/config";
import { globalErrorMessagesFor } from "@/i18n/global-error-messages";
import { errorReference, toSafeError } from "@/lib/errors/normalize";

import "@/styles/globals.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

// Replaces the whole document when the locale layout itself fails, so no providers, theme, or
// loaded messages are available. It renders statically bundled messages for the URL's locale and
// never shows `error.message`. Inline UI avoids a layouts `ErrorState` dependency.
export default function GlobalError({ error, retry }: GlobalErrorProps) {
  const { locale, messages } = globalErrorMessagesFor(usePathname());
  const safe = toSafeError(error);
  const reference = errorReference(safe);

  return (
    <html lang={locale} dir={getLocaleDirection(locale)}>
      <body className="min-h-dvh">
        <title>{messages.documentTitle}</title>
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-6 py-16">
          <h1 className="text-3xl font-semibold tracking-tight">{messages.title}</h1>
          <p className="text-muted-foreground">{messages.description}</p>
          {reference !== undefined ? (
            <p className="text-sm text-muted-foreground">
              {messages.reference}: <code className="font-mono">{reference}</code>
            </p>
          ) : null}
          <button
            type="button"
            onClick={retry}
            className="w-fit rounded-md border border-border px-3 py-2 text-sm font-medium"
          >
            {messages.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
