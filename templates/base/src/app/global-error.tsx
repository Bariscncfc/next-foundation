"use client";

import "@/styles/globals.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function GlobalError({ error, retry }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <title>Something went wrong | Next Foundation</title>
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
          <h1 className="text-3xl font-semibold tracking-tight">Something went wrong</h1>
          <p role="alert" className="text-foreground/75">
            The application failed to load. Please try again.
          </p>
          {error.digest ? (
            <p className="text-sm text-foreground/75">
              Reference: <code className="font-mono">{error.digest}</code>
            </p>
          ) : null}
          <button
            type="button"
            onClick={retry}
            className="rounded-md bg-foreground px-4 py-2 font-medium text-background hover:bg-foreground/85 focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
