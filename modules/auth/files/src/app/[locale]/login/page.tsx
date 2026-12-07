import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LoginForm } from "@/components/shared/auth/login-form";
import { siteConfig } from "@/config/site";
import { isLocale } from "@/i18n/config";
import { localizeHref } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";
import { readReturnToParam, redirectAuthenticatedGuest } from "@/lib/auth/login-page";
import { authProviderActions } from "@/lib/auth/server/auth-provider-actions";
import { getSession } from "@/lib/auth/server/session";
import { AuthProvider } from "@/providers/auth-provider";
import { ClientMessagesProvider } from "@/providers/client-messages-provider";

interface LoginPageProps {
  readonly params: LocaleParams;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: "auth" });
  return { title: t("login.metadataTitle") };
}

export default async function LoginPage({ params, searchParams }: LoginPageProps) {
  const locale = await resolveRequestLocale(params);
  const loginPath = localizeHref("/login", locale);
  const homePath = localizeHref("/", locale);
  const t = await getTranslations({ locale, namespace: "auth" });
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
    authenticatedRedirect: homePath,
    loginPath,
  });

  return (
    <ClientMessagesProvider namespaces={["auth"]}>
      <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-8 px-4 py-10">
        <p className="text-center text-sm font-semibold tracking-widest text-muted-foreground uppercase">
          {siteConfig.name}
        </p>
        <AuthProvider actions={authProviderActions} navigateOnAuthChange initialSession={null}>
          <LoginForm
            returnTo={returnTo}
            labels={{
              title: t("login.title"),
              description: t("login.description"),
              identifierLabel: t("login.identifierLabel"),
              secretLabel: t("login.secretLabel"),
              submitLabel: t("login.submit"),
              pendingLabel: t("login.pending"),
              errorTitle: t("login.errorTitle"),
            }}
          />
        </AuthProvider>
      </main>
    </ClientMessagesProvider>
  );
}
