"use client";

import { ExternalLinkIcon, MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { NavLink } from "@/types/navigation";
import { cn } from "@/utils/cn";
import { getActiveHref, isActiveLink, isExternalHref, normalizePathname } from "@/utils/navigation";

type PublicNavProps = {
  items: readonly NavLink[];
  /** Accessible name of the navigation landmark. */
  label?: string;
  /** Screen reader suffix of external links. */
  externalLinkLabel?: string;
};

function useActiveHref(items: readonly NavLink[]) {
  const pathname = usePathname();
  return { pathname, activeHref: getActiveHref([{ items }], pathname) };
}

function PublicNavLink({
  link,
  pathname,
  activeHref,
  className,
  externalLinkLabel,
  onNavigate,
}: {
  link: NavLink;
  pathname: string;
  activeHref: string | undefined;
  className: string;
  externalLinkLabel: string;
  onNavigate?: () => void;
}) {
  if (link.disabled) {
    return (
      <span role="link" aria-disabled="true" className={cn(className, "opacity-50")}>
        {link.title}
      </span>
    );
  }

  if (link.external ?? isExternalHref(link.href)) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>
        {link.title}
        <ExternalLinkIcon aria-hidden="true" className="size-3.5 opacity-60" />
        <span className="sr-only"> {externalLinkLabel}</span>
      </a>
    );
  }

  const active = isActiveLink(link, activeHref);
  const exact = normalizePathname(pathname) === normalizePathname(link.href);
  return (
    <Link
      href={link.href}
      aria-current={active ? (exact ? "page" : "true") : undefined}
      data-active={active || undefined}
      className={className}
      onClick={onNavigate}
    >
      {link.title}
    </Link>
  );
}

const linkBase =
  "inline-flex items-center gap-1.5 rounded-md font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-active:bg-muted data-active:text-foreground";

/** Horizontal navigation for `md` and wider screens. */
export function PublicNav({
  items,
  label = "Main",
  externalLinkLabel = "(opens in a new tab)",
}: PublicNavProps) {
  const { pathname, activeHref } = useActiveHref(items);

  return (
    <nav aria-label={label} className="hidden md:block">
      <ul className="flex items-center gap-1">
        {items.map((link) => (
          <li key={link.href}>
            <PublicNavLink
              link={link}
              pathname={pathname}
              activeHref={activeHref}
              externalLinkLabel={externalLinkLabel}
              className={cn(linkBase, "px-3 py-2 text-sm")}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}

type PublicMobileNavProps = PublicNavProps & {
  /** Drawer heading. */
  title?: string;
  /** Accessible name of the menu button. */
  openLabel?: string;
  /** Screen reader description of the drawer. */
  description?: string;
  /** Accessible name of the drawer's close button. */
  closeLabel?: string;
  /** Additional drawer content below the links, such as a call to action. */
  children?: ReactNode;
};

/** Menu button and navigation drawer below the `md` breakpoint. */
export function PublicMobileNav({
  items,
  label = "Main",
  title = "Menu",
  openLabel = "Open menu",
  description = "Site navigation",
  closeLabel = "Close",
  externalLinkLabel = "(opens in a new tab)",
  children,
}: PublicMobileNavProps) {
  const [open, setOpen] = useState(false);
  const { pathname, activeHref } = useActiveHref(items);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={openLabel}>
          <MenuIcon aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72" closeLabel={closeLabel}>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>
        </SheetHeader>
        <nav aria-label={label} className="px-2">
          <ul className="flex flex-col gap-1">
            {items.map((link) => (
              <li key={link.href}>
                <PublicNavLink
                  link={link}
                  pathname={pathname}
                  activeHref={activeHref}
                  externalLinkLabel={externalLinkLabel}
                  className={cn(linkBase, "w-full px-3 py-2.5 text-base")}
                  onNavigate={() => setOpen(false)}
                />
              </li>
            ))}
          </ul>
        </nav>
        {children ? <div className="mt-auto border-t p-4">{children}</div> : null}
      </SheetContent>
    </Sheet>
  );
}
