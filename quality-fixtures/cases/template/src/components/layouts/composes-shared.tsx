// expect: clean
import type { ReactNode } from "react";

import { AppShell } from "@/components/layouts/app-shell";
import { PageContainer } from "@/components/shared/content/page-container";
import { Button } from "@/components/ui/button";
import type { NavLink } from "@/types/navigation";
import { cn } from "@/utils/cn";

export function MinimalLayout({ children, links }: { children: ReactNode; links: NavLink[] }) {
  return (
    <AppShell header={<Button className={cn("m-2")}>{links.length}</Button>}>
      <PageContainer>{children}</PageContainer>
    </AppShell>
  );
}
