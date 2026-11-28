// expect: clean
import type { ReactNode } from "react";

import { DashboardLayout } from "@/components/layouts/dashboard-layout";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import type { NavGroup } from "@/types/navigation";

const navigation: NavGroup[] = [{ items: [{ title: "Home", href: "/workspace" }] }];

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardLayout navigation={navigation} themeSwitcher={<ThemeSwitcher />}>
      {children}
    </DashboardLayout>
  );
}
