"use client";

type ErrorPageProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Something went wrong</h1>
      <p role="alert" className="text-foreground/75">
        An unexpected error occurred while loading this page. Please try again.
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
  );
}
