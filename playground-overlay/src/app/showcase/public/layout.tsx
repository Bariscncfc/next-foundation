import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { PublicLayout } from "@/components/layouts/public-layout";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { Button } from "@/components/ui/button";

import { publicBase, publicNavigation } from "../_data/demo";

export const metadata: Metadata = {
  title: { default: "Public layout", template: "%s | Public layout" },
};

export default function ShowcasePublicLayout({ children }: { children: ReactNode }) {
  return (
    <PublicLayout
      brand={
        <Link
          href={publicBase}
          className="flex items-center gap-2 rounded-md font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <BoxIcon aria-hidden="true" className="size-5" />
          <span>Acme</span>
        </Link>
      }
      navigation={publicNavigation}
      actions={
        <>
          <ThemeSwitcher />
          <Button asChild size="sm">
            <Link href="/showcase/auth">Get started</Link>
          </Button>
        </>
      }
      mobileMenuFooter={
        <p className="text-sm text-muted-foreground">Playground demonstration of PublicLayout.</p>
      }
      footer={
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p>Playground demonstration. No company information is hardcoded in the layout.</p>
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-4">
              <li>
                <Link href="/showcase" className="underline-offset-4 hover:underline">
                  All showcases
                </Link>
              </li>
              <li>
                <Link href="/design-system" className="underline-offset-4 hover:underline">
                  Design system
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      }
    >
      {children}
    </PublicLayout>
  );
}
