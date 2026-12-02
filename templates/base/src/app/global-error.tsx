"use client";

import { ErrorState } from "@/components/shared/feedback/error-state";

import "@/styles/globals.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

// Replaces the whole document when the locale layout itself fails, so no locale, messages, or
// providers are available. It deliberately renders static default-locale text.
export default function GlobalError({ error, retry }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <title>Something went wrong | Next Foundation</title>
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-6 py-16">
          <ErrorState
            as="h1"
            bordered={false}
            description="The application failed to load. Please try again."
            reference={error.digest}
            onRetry={retry}
          />
        </main>
      </body>
    </html>
  );
}
