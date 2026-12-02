"use client";

import { useLocale } from "next-intl";

import { UserMenu } from "@/components/shared/navigation/user-menu";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { Link, localizeHref } from "@/i18n/navigation";

import { getNoteSelectionStore } from "../stores/note-selection.store";

export function clearAuthShowcaseStores(): void {
  getNoteSelectionStore().getState().clearSelection();
}

export function AuthHeaderAccountSlot() {
  const { isAuthenticated, user, logout } = useAuth();
  const locale = useLocale();

  if (!isAuthenticated || user === null) {
    return (
      <Button asChild size="sm" variant="outline">
        <Link href="/showcase/auth/login">Sign in</Link>
      </Button>
    );
  }

  return (
    <UserMenu
      user={{
        name: user.name ?? user.id,
        email: user.email,
        imageUrl: user.imageUrl,
      }}
      items={[
        { label: "Auth overview", href: localizeHref("/showcase/auth", locale) },
        { label: "Protected workspace", href: localizeHref("/showcase/auth/protected", locale) },
      ]}
      onSignOut={async () => {
        await logout({ redirectTo: localizeHref("/showcase/auth", locale) });
      }}
    />
  );
}
