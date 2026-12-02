"use client";

import { RouteError } from "@/components/shared/feedback/route-error";
import { Button } from "@/components/ui/button";
import { useRouteErrorLabels } from "@/i18n/labels";
import { Link } from "@/i18n/navigation";

type ShowcaseErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

// Route-level boundary for every showcase page: the locale layout and its providers stay mounted.
export default function ShowcaseError({ error, retry }: ShowcaseErrorProps) {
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
