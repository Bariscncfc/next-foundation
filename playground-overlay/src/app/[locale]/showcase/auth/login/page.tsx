import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";

import { AuthLayout } from "@/components/layouts/auth-layout";
import { DemoLoginForm } from "@/features/auth-showcase";
import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { Link, localizeHref } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { sanitizeRedirectPath } from "@/lib/auth/redirects";
import { protectGuestRoute } from "@/lib/auth/server/route-access";

import { AuthShowcaseProvider } from "../_provider";

export const metadata: Metadata = { title: "Sign in (Auth showcase)" };

interface LoginPageProps {
  readonly params: LocaleParams;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AuthShowcaseLoginPage({ params, searchParams }: LoginPageProps) {
  const locale = await resolveRequestLocale(params);
  const loginPath = localizeHref("/showcase/auth/login", locale);
  const overviewPath = localizeHref("/showcase/auth", locale);
  await connection();
  const resolvedParams = await searchParams;
  const rawReturnTo =
    typeof resolvedParams.returnTo === "string" ? resolvedParams.returnTo : undefined;

  await protectGuestRoute({
    returnTo: rawReturnTo,
    authenticatedRedirect: overviewPath,
    loginPath,
    sessionLoader: playgroundAuthRuntime.getSession,
  });

  const sanitizedReturnTo = sanitizeRedirectPath(rawReturnTo, {
    fallback: overviewPath,
    // Matches the login page in every locale (see `sanitizeRedirectPath`).
    disallowedPaths: [loginPath],
  });

  return (
    <AuthShowcaseProvider initialSession={null}>
      <AuthLayout
        brand={
          <Link href="/showcase/auth" className="flex items-center gap-2 font-semibold">
            <BoxIcon aria-hidden="true" className="size-5" />
            Acme Security
          </Link>
        }
        footer={<p>Playground demonstration only. No real user credentials are accepted.</p>}
      >
        <DemoLoginForm returnTo={rawReturnTo} sanitizedReturnTo={sanitizedReturnTo} />
      </AuthLayout>
    </AuthShowcaseProvider>
  );
}
