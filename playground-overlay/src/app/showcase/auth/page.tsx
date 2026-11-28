import { BoxIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AuthLayout } from "@/components/layouts/auth-layout";

import { AuthPlaceholder } from "../_components/auth-placeholder";

export const metadata: Metadata = { title: "Auth layout (centered)" };

export default function CenteredAuthPage() {
  return (
    <AuthLayout
      brand={
        <Link href="/showcase" className="flex items-center gap-2 font-semibold">
          <BoxIcon aria-hidden="true" className="size-5" />
          Acme
        </Link>
      }
      footer={<p>Playground demonstration. Static content only.</p>}
    >
      <AuthPlaceholder
        alternate={{ href: "/showcase/auth/split", label: "View the split-screen variant" }}
      />
    </AuthLayout>
  );
}
