import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { AuthLayout } from "@/components/layouts/auth-layout";
import { DemoLoginForm } from "@/features/auth-showcase";
import { playgroundAuthRuntime } from "@/features/auth-showcase/server";
import { sanitizeRedirectPath } from "@/lib/auth/redirects";
import { protectGuestRoute } from "@/lib/auth/server/route-access";

import { AuthShowcaseProvider } from "../_provider";

export const metadata: Metadata = { title: "Sign in (Auth showcase)" };

interface LoginPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AuthShowcaseLoginPage({ searchParams }: LoginPageProps) {
  await connection();
  const resolvedParams = await searchParams;
  const rawReturnTo =
    typeof resolvedParams.returnTo === "string" ? resolvedParams.returnTo : undefined;

  await protectGuestRoute({
    returnTo: rawReturnTo,
    authenticatedRedirect: "/showcase/auth",
    loginPath: "/showcase/auth/login",
    sessionLoader: playgroundAuthRuntime.getSession,
  });

  const sanitizedReturnTo = sanitizeRedirectPath(rawReturnTo, {
    fallback: "/showcase/auth",
    disallowedPaths: ["/showcase/auth/login"],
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
