"use client";

import { KeyboardIcon, UserIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { UserMenu } from "@/components/shared/navigation/user-menu";
import { userMenuLabels } from "@/i18n/labels";
import { localizeHref } from "@/i18n/navigation";

import { dashboardBase } from "../_data/demo";

/** Client wrapper so the demo can pass callbacks to the presentational UserMenu. */
export function DemoUserMenu() {
  const locale = useLocale();
  const t = useTranslations("navigation");

  return (
    <UserMenu
      {...userMenuLabels(t)}
      user={{ name: "Alex Morgan", email: "alex.morgan@example.com" }}
      items={[
        {
          label: "Profile",
          href: localizeHref(`${dashboardBase}/settings/profile`, locale),
          icon: <UserIcon aria-hidden="true" />,
        },
        {
          label: "Keyboard shortcuts",
          icon: <KeyboardIcon aria-hidden="true" />,
          onSelect: () => {
            toast.info("Press Ctrl+B (⌘B on macOS) to toggle the sidebar.");
          },
        },
      ]}
      onSignOut={() => {
        toast.info("Demo only. Signing out is provided by the authentication module (P8).");
      }}
    />
  );
}
