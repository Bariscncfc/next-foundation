"use client";

import { useTranslations } from "next-intl";

import { ErrorState } from "@/components/shared/feedback/error-state";

type ErrorPageProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

// Uses the `common` and `errors` namespaces, which the locale layout always sends to the browser.
export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const t = useTranslations("errors");
  const tCommon = useTranslations("common");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center px-6 py-16">
      <ErrorState
        as="h1"
        bordered={false}
        title={t("generic.title")}
        description={t("page.description")}
        reference={error.digest}
        referenceLabel={t("generic.reference")}
        onRetry={retry}
        retryLabel={tCommon("actions.retry")}
      />
    </main>
  );
}
