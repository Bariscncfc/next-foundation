"use client";

import { errorReference, toSafeError } from "@/lib/errors/normalize";

import "@/styles/globals.css";

type GlobalErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function GlobalError({ error, retry }: GlobalErrorProps) {
  const reference = errorReference(toSafeError(error));

  return (
    <html lang="en">
      <body>
        <title>Application error</title>
        <main>
          <h1>Something went wrong</h1>
          {reference && <p>Reference: {reference}</p>}
          <button type="button" onClick={retry}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
