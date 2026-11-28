"use client";

import { ErrorState } from "@/components/shared/feedback/error-state";

type ErrorPageProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function ErrorPage({ error, retry }: ErrorPageProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-6 py-16">
      <ErrorState
        as="h1"
        bordered={false}
        description="An unexpected error occurred while loading this page. Please try again."
        reference={error.digest}
        onRetry={retry}
      />
    </main>
  );
}
