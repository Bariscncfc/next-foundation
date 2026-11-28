"use client";

import { Button } from "@/components/ui/button";
type ErrorPageProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col items-start justify-center gap-4 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Something went wrong</h1>
      <p role="alert" className="text-muted-foreground">
        An unexpected error occurred while loading this page. Please try again.
      </p>
      {error.digest ? (
        <p className="text-sm text-muted-foreground">
          Reference: <code className="font-mono">{error.digest}</code>
        </p>
      ) : null}
      <Button type="button" onClick={retry}>
        Try again
      </Button>
    </main>
  );
}
