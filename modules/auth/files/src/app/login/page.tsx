import type { Metadata } from "next";

import { LoginForm } from "@/components/shared/auth/login-form";
import { siteConfig } from "@/config/site";
import { readReturnToParam, redirectAuthenticatedGuest } from "@/lib/auth/login-page";
import { authProviderActions } from "@/lib/auth/server/auth-provider-actions";
import { getSession } from "@/lib/auth/server/session";
import { AuthProvider } from "@/providers/auth-provider";

export const metadata: Metadata = {
  title: "Sign in",
};

interface LoginPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const resolved = await searchParams;
  const returnTo = readReturnToParam(resolved);

  let session = null;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  redirectAuthenticatedGuest({
    session,
    returnTo,
    authenticatedRedirect: "/",
    loginPath: "/login",
  });

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-4 py-10">
      <p className="text-center text-sm font-semibold tracking-widest text-muted-foreground uppercase">
        {siteConfig.name}
      </p>
      <AuthProvider actions={authProviderActions} navigateOnAuthChange initialSession={null}>
        <LoginForm returnTo={returnTo} />
      </AuthProvider>
    </main>
  );
}
