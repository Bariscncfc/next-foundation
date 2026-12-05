"use client";

import { useLocale, useTranslations } from "next-intl";

import { Breadcrumbs } from "@/components/shared/navigation/breadcrumbs";
import { usePathname } from "@/i18n/navigation";
import { localizeBreadcrumbs } from "@/i18n/navigation.layouts";
import type { BreadcrumbEntry } from "@/types/navigation";

import { dashboardBase, demoUsers, settingsSections } from "../_data/demo";

// Labels come from the application, not from the URL: unknown segments and raw identifiers are
// never shown. Labels that need server data belong in the page, through PageHeader breadcrumbs.
const staticLabels: Record<string, string> = {
  users: "Users",
  "users-old": "Archived users",
  projects: "Projects",
  settings: "Settings",
  admin: "Administration",
  audit: "Audit log",
};

function labelFor(segments: string[], index: number): string | undefined {
  const segment = segments[index] ?? "";
  if (segments[0] === "users" && index === 1) {
    return demoUsers.find((user) => user.id === segment)?.name ?? "User";
  }
  if (segments[0] === "settings" && index === 1) {
    return segment in settingsSections
      ? settingsSections[segment as keyof typeof settingsSections].title
      : undefined;
  }
  return staticLabels[segment];
}

export function DashboardBreadcrumbs() {
  // The locale-aware `usePathname` returns the path without its locale prefix (`/showcase/...`).
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations("navigation");
  const segments = pathname.slice(dashboardBase.length).split("/").filter(Boolean);
  const items: BreadcrumbEntry[] = [{ label: "Workspace", href: dashboardBase }];
  if (segments.length === 0) items.push({ label: "Overview" });

  segments.forEach((_, index) => {
    const label = labelFor(segments, index);
    // Settings has no index page, so its crumb is plain text.
    const linkable = !(segments[0] === "settings" && index === 0);
    if (label) {
      items.push({
        label,
        href: linkable ? `${dashboardBase}/${segments.slice(0, index + 1).join("/")}` : undefined,
      });
    }
  });

  return <Breadcrumbs items={localizeBreadcrumbs(items, locale)} label={t("breadcrumb")} />;
}
