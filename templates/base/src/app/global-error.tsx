"use client";

import { usePathname } from "next/navigation";

import { ErrorState } from "@/components/shared/feedback/error-state";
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
// never shows `error.message`.
export default function GlobalError({ error, retry }: GlobalErrorProps) {
  const { locale, messages } = globalErrorMessagesFor(usePathname());
  const safe = toSafeError(error);

  return (
    <html lang={locale} dir={getLocaleDirection(locale)}>
      <body className="min-h-dvh">
        <title>{messages.documentTitle}</title>
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-6 py-16">
          <ErrorState
            as="h1"
            bordered={false}
            title={messages.title}
            description={messages.description}
            reference={errorReference(safe)}
            referenceLabel={messages.reference}
            onRetry={retry}
            retryLabel={messages.retry}
          />
        </main>
      </body>
    </html>
  );
}
