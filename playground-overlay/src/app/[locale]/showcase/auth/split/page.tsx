import { BoxIcon, QuoteIcon } from "lucide-react";
import type { Metadata } from "next";

import { AuthLayout } from "@/components/layouts/auth-layout";
import { Link } from "@/i18n/navigation";
import { type LocaleParams, resolveRequestLocale } from "@/i18n/server";

import { AuthPlaceholder } from "../../_components/auth-placeholder";

export const metadata: Metadata = { title: "Auth layout (split screen)" };

export default async function SplitAuthPage({ params }: { params: LocaleParams }) {
  await resolveRequestLocale(params);
  return (
    <AuthLayout
      brand={
        <Link href="/showcase" className="flex items-center gap-2 font-semibold">
          <BoxIcon aria-hidden="true" className="size-5" />
          Acme
        </Link>
      }
      aside={
        <figure className="flex max-w-md flex-col gap-4">
          <QuoteIcon aria-hidden="true" className="size-8 text-muted-foreground" />
          <blockquote className="font-heading text-2xl font-medium text-balance">
            The aside slot holds supplementary content and is hidden below the lg breakpoint.
          </blockquote>
          <figcaption className="text-sm text-muted-foreground">
            Playground demonstration
          </figcaption>
        </figure>
      }
      footer={<p>Playground demonstration. Static content only.</p>}
    >
      <AuthPlaceholder alternate={{ href: "/showcase/auth", label: "View the centered variant" }} />
    </AuthLayout>
  );
}
