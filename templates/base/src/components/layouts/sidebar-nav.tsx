"use client";

import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ComponentProps, type ReactNode, useId, useState } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { NavGroup, NavItem, NavLink } from "@/types/navigation";
import {
  containsActiveLink,
  getActiveHref,
  isActiveLink,
  isExternalHref,
  normalizePathname,
} from "@/utils/navigation";

type NavContext = {
  pathname: string;
  activeHref: string | undefined;
  onNavigate: () => void;
  externalLinkLabel: string;
  submenuLabel: string;
};

function ariaCurrent(link: NavLink, { pathname, activeHref }: NavContext) {
  if (!isActiveLink(link, activeHref)) return undefined;
  // "page" for the exact page; "true" for the current section (a descendant route).
  return normalizePathname(pathname) === normalizePathname(link.href) ? "page" : "true";
}

type NavAnchorProps = ComponentProps<"a"> & { link: NavLink; context: NavContext };

/**
 * The element inside a menu button: a Next.js link, an external link, or unavailable text. It
 * forwards the props that `asChild` merges onto it.
 */
function NavAnchor({ link, context, children, onClick, ...props }: NavAnchorProps) {
  const label = (
    <>
      {children}
      {link.badge !== undefined ? <span className="sr-only">, {link.badge}</span> : null}
    </>
  );

  if (link.disabled) {
    return (
      <span role="link" aria-disabled="true" onClick={onClick} {...props}>
        {label}
      </span>
    );
  }

  if (link.external ?? isExternalHref(link.href)) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" onClick={onClick} {...props}>
        {label}
        <ExternalLinkIcon aria-hidden="true" className="ml-auto opacity-60" />
        <span className="sr-only"> {context.externalLinkLabel}</span>
      </a>
    );
  }

  return (
    <Link
      href={link.href}
      aria-current={ariaCurrent(link, context)}
      {...props}
      onClick={(event) => {
        // Compose: the tooltip trigger merged through `asChild` passes its own onClick in props.
        onClick?.(event);
        context.onNavigate();
      }}
    >
      {label}
    </Link>
  );
}

function ItemIcon({ item }: { item: NavItem | NavLink }) {
  if (item.icon) return <span aria-hidden="true">{item.icon}</span>;
  // Without an icon, the collapsed sidebar shows the first letter instead of a clipped label.
  return (
    <span
      aria-hidden="true"
      className="hidden size-4 shrink-0 items-center justify-center text-xs font-semibold group-data-[collapsible=icon]:flex"
    >
      {item.title.charAt(0)}
    </span>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <span className="min-w-0 flex-1 truncate">{children}</span>;
}

function Badge({ item }: { item: NavItem | NavLink }) {
  if (item.badge === undefined) return null;
  return <SidebarMenuBadge aria-hidden="true">{item.badge}</SidebarMenuBadge>;
}

function SubMenu({ items, context }: { items: readonly NavLink[]; context: NavContext }) {
  return (
    <SidebarMenuSub>
      {items.map((child) => (
        <SidebarMenuSubItem key={child.href}>
          <SidebarMenuSubButton asChild isActive={isActiveLink(child, context.activeHref)}>
            <NavAnchor link={child} context={context}>
              <Title>{child.title}</Title>
            </NavAnchor>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      ))}
    </SidebarMenuSub>
  );
}

function CollapsibleNavItem({
  item,
  items,
  context,
}: {
  item: NavItem;
  items: readonly NavLink[];
  context: NavContext;
}) {
  const { state, isMobile, setOpen } = useSidebar();
  const containsActive = containsActiveLink(item, context.activeHref);
  const [expanded, setExpanded] = useState(containsActive);
  // Expand when navigation moves into this section (state adjusted during render, not in an effect).
  const [previousContainsActive, setPreviousContainsActive] = useState(containsActive);
  if (containsActive !== previousContainsActive) {
    setPreviousContainsActive(containsActive);
    if (containsActive) setExpanded(true);
  }
  const iconOnly = state === "collapsed" && !isMobile;

  return (
    <Collapsible asChild open={expanded} onOpenChange={setExpanded} className="group/collapsible">
      <SidebarMenuItem>
        {item.href !== undefined ? (
          <>
            <SidebarMenuButton asChild isActive={containsActive} tooltip={item.title}>
              <NavAnchor link={item} context={context}>
                <ItemIcon item={item} />
                <Title>{item.title}</Title>
              </NavAnchor>
            </SidebarMenuButton>
            <CollapsibleTrigger asChild>
              <SidebarMenuAction
                aria-label={context.submenuLabel.replaceAll("{title}", item.title)}
                className="transition-transform group-data-[state=open]/collapsible:rotate-90"
              >
                <ChevronRightIcon aria-hidden="true" />
              </SidebarMenuAction>
            </CollapsibleTrigger>
          </>
        ) : (
          <CollapsibleTrigger asChild>
            <SidebarMenuButton
              tooltip={item.title}
              disabled={item.disabled}
              isActive={containsActive && (!expanded || iconOnly)}
              onClick={(event) => {
                // Nested links are hidden in the icon-only sidebar: expand it to reveal them.
                if (!iconOnly) return;
                event.preventDefault();
                setOpen(true);
                setExpanded(true);
              }}
            >
              <ItemIcon item={item} />
              <Title>{item.title}</Title>
              <ChevronRightIcon
                aria-hidden="true"
                className="transition-transform group-data-[state=open]/collapsible:rotate-90"
              />
            </SidebarMenuButton>
          </CollapsibleTrigger>
        )}
        <CollapsibleContent>
          <SubMenu items={items} context={context} />
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function NavMenuItem({ item, context }: { item: NavItem; context: NavContext }) {
  if (item.items && item.items.length > 0) {
    return <CollapsibleNavItem item={item} items={item.items} context={context} />;
  }
  if (item.href === undefined) return null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActiveLink(item, context.activeHref)}
        tooltip={item.title}
      >
        <NavAnchor link={item} context={context}>
          <ItemIcon item={item} />
          <Title>{item.title}</Title>
        </NavAnchor>
      </SidebarMenuButton>
      <Badge item={item} />
    </SidebarMenuItem>
  );
}

function NavGroupSection({ group, context }: { group: NavGroup; context: NavContext }) {
  const labelId = useId();

  return (
    <SidebarGroup>
      {group.title ? <SidebarGroupLabel id={labelId}>{group.title}</SidebarGroupLabel> : null}
      <SidebarGroupContent>
        <SidebarMenu aria-labelledby={group.title ? labelId : undefined}>
          {group.items.map((item) => (
            <NavMenuItem key={item.href ?? item.title} item={item} context={context} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

type SidebarNavProps = {
  groups: readonly NavGroup[];
  /** Accessible name of the navigation landmark. */
  label?: string;
  /** Screen reader suffix of external links. */
  externalLinkLabel?: string;
  /** Accessible name of a section's expand button; `{title}` is replaced by the section title. */
  submenuLabel?: string;
};

/**
 * Renders navigation groups inside a `Sidebar`. Exactly one link (the most specific match for the
 * current pathname) is marked active; following a link closes the mobile drawer.
 */
export function SidebarNav({
  groups,
  label = "Main",
  externalLinkLabel = "(opens in a new tab)",
  submenuLabel = "{title} pages",
}: SidebarNavProps) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const context: NavContext = {
    pathname,
    activeHref: getActiveHref(groups, pathname),
    onNavigate: () => {
      if (isMobile) setOpenMobile(false);
    },
    externalLinkLabel,
    submenuLabel,
  };

  return (
    <nav aria-label={label} className="flex flex-col">
      {groups.map((group, index) => (
        <NavGroupSection key={group.title ?? index} group={group} context={context} />
      ))}
    </nav>
  );
}
