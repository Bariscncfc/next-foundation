"use client";

import { LogOutIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Display data only. Fetch it on the server (for example from the session) and pass it in. */
export type UserMenuUser = {
  name: string;
  email?: string;
  imageUrl?: string;
};

/** A menu entry: a link, or an action handled by the caller. */
export type UserMenuItem = { label: string; icon?: ReactNode } & (
  | { href: string; onSelect?: undefined }
  | { href?: undefined; onSelect: () => void | Promise<void> }
);

type UserMenuProps = {
  user: UserMenuUser;
  items?: readonly UserMenuItem[];
  /**
   * Called when "Sign out" is selected; the entry is hidden when omitted. It may be a Server
   * Action. Rejections are not caught here: handle errors inside the callback.
   */
  onSignOut?: () => void | Promise<void>;
  signOutLabel?: string;
  /** Accessible name of the trigger button. */
  label?: string;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return letters
    .map((part) => part?.charAt(0) ?? "")
    .join("")
    .toUpperCase();
}

/** Presentational account menu: avatar trigger, user details, links, and an optional sign-out. */
export function UserMenu({
  user,
  items = [],
  onSignOut,
  signOutLabel = "Sign out",
  label = "Account menu",
}: UserMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={label}>
          <Avatar>
            {user.imageUrl ? <AvatarImage src={user.imageUrl} alt="" /> : null}
            <AvatarFallback aria-hidden="true">{initials(user.name)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-0.5 font-normal">
          <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
          {user.email ? (
            <span className="truncate text-xs text-muted-foreground">{user.email}</span>
          ) : null}
        </DropdownMenuLabel>
        {items.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              {items.map((item) =>
                item.href !== undefined ? (
                  <DropdownMenuItem key={item.label} asChild>
                    <Link href={item.href}>
                      {item.icon}
                      {item.label}
                    </Link>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem key={item.label} onSelect={() => void item.onSelect()}>
                    {item.icon}
                    {item.label}
                  </DropdownMenuItem>
                ),
              )}
            </DropdownMenuGroup>
          </>
        ) : null}
        {onSignOut ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void onSignOut()}>
              <LogOutIcon aria-hidden="true" />
              {signOutLabel}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
