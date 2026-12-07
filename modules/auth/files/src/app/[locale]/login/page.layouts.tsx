import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthLayout } from "@/components/layouts/auth-layout";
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
      <AuthLayout brand={<span className="font-semibold tracking-tight">{siteConfig.name}</span>}>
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
      </AuthLayout>
    </ClientMessagesProvider>
  );
}
