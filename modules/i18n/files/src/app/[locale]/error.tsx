"use client";

import { RouteError } from "@/components/shared/feedback/route-error";
import { Button } from "@/components/ui/button";
import { useRouteErrorLabels } from "@/i18n/labels";
import { Link } from "@/i18n/navigation";

type ErrorPageProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

// Catches errors below the locale layout, so translations and providers stay available. Errors in
// the locale layout itself reach `app/global-error.tsx`. Nested segments can add their own
// `error.tsx` with `<RouteError as="h2" />` to keep their surrounding layout on screen.
export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const labels = useRouteErrorLabels();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-6 py-16">
      <RouteError
        error={error}
        retry={retry}
        labels={labels}
        action={
          <Button variant="outline" asChild>
            <Link href="/">{labels.backHome}</Link>
          </Button>
        }
      />
    </main>
  );
}
