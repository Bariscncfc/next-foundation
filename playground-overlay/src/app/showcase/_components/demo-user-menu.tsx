"use client";

import { KeyboardIcon, UserIcon } from "lucide-react";
import { toast } from "sonner";

import { UserMenu } from "@/components/shared/navigation/user-menu";

import { dashboardBase } from "../_data/demo";

/** Client wrapper so the demo can pass callbacks to the presentational UserMenu. */
export function DemoUserMenu() {
  return (
    <UserMenu
      user={{ name: "Alex Morgan", email: "alex.morgan@example.com" }}
      items={[
        {
          label: "Profile",
          href: `${dashboardBase}/settings/profile`,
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
