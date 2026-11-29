"use client";

import Link from "next/link";

import { UserMenu } from "@/components/shared/navigation/user-menu";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";

import { getNoteSelectionStore } from "../stores/note-selection.store";

export function clearAuthShowcaseStores(): void {
  getNoteSelectionStore().getState().clearSelection();
}

export function AuthHeaderAccountSlot() {
  const { isAuthenticated, user, logout } = useAuth();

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
        { label: "Auth overview", href: "/showcase/auth" },
        { label: "Protected workspace", href: "/showcase/auth/protected" },
      ]}
      onSignOut={async () => {
        await logout({ redirectTo: "/showcase/auth" });
      }}
    />
  );
}
