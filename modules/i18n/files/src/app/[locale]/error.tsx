"use client";

import { useRouteErrorLabels } from "@/i18n/labels";
import { Link } from "@/i18n/navigation";
import { errorReference, toSafeError } from "@/lib/errors/normalize";

type ErrorPageProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

// Catches errors below the locale layout, so translations stay available. Errors in the locale
// layout itself reach `app/global-error.tsx`. Uses inline UI so layouts feedback is not required.
export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const labels = useRouteErrorLabels();
  const safe = toSafeError(error);
  const reference = errorReference(safe);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">{labels.title}</h1>
      <p className="text-muted-foreground">{labels.description}</p>
      {reference !== undefined ? (
        <p className="text-sm text-muted-foreground">
          {labels.reference}: <code className="font-mono">{reference}</code>
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={retry}
          className="rounded-md border border-border px-3 py-2 text-sm font-medium"
        >
          {labels.retry}
        </button>
        <Link
          href="/"
          className="rounded-md border border-border px-3 py-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          {labels.backHome}
        </Link>
      </div>
    </main>
  );
}
