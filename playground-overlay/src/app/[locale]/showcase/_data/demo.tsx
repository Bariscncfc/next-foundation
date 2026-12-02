// Static demonstration data for the playground layout showcase. Never shipped to generated apps.
import {
  BarChart3Icon,
  BookOpenIcon,
  FolderKanbanIcon,
  LayoutDashboardIcon,
  ScrollTextIcon,
  SettingsIcon,
  UsersIcon,
} from "lucide-react";

import type { NavGroup, NavLink } from "@/types/navigation";

export const dashboardBase = "/showcase/dashboard";
export const publicBase = "/showcase/public";

export const demoUsers = [
  { id: "u-1001", name: "Ada Lovelace", email: "ada@example.com", role: "Owner" },
  { id: "u-1002", name: "Grace Hopper", email: "grace@example.com", role: "Admin" },
  { id: "u-1003", name: "Alan Turing", email: "alan@example.com", role: "Member" },
  {
    id: "u-1004",
    name: "Maria Gaetana Agnesi de la Cruz-Montgomery",
    email: "maria.gaetana.agnesi.de.la.cruz-montgomery@example.com",
    role: "Member",
  },
] as const;

export const settingsSections = {
  profile: { title: "Profile", description: "Name, avatar, and contact details." },
  billing: { title: "Billing", description: "Plan, invoices, and payment methods." },
  notifications: {
    title: "Notification preferences and delivery schedules",
    description: "A deliberately long label to show truncation in navigation and breadcrumbs.",
  },
} as const;

export type SettingsSection = keyof typeof settingsSections;

export const dashboardNavigation: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      {
        title: "Overview",
        href: dashboardBase,
        match: "exact",
        icon: <LayoutDashboardIcon />,
      },
      { title: "Users", href: `${dashboardBase}/users`, icon: <UsersIcon />, badge: 4 },
      // A sibling whose path starts with "/users": it must not activate "Users" (and vice versa).
      { title: "Archived users", href: `${dashboardBase}/users-old`, icon: <ScrollTextIcon /> },
      {
        title: "Projects",
        href: `${dashboardBase}/projects`,
        icon: <FolderKanbanIcon />,
        badge: "New",
      },
      {
        title: "Reports",
        href: `${dashboardBase}/reports`,
        icon: <BarChart3Icon />,
        disabled: true,
      },
    ],
  },
  {
    title: "Configuration",
    items: [
      {
        title: "Settings",
        icon: <SettingsIcon />,
        items: (Object.keys(settingsSections) as SettingsSection[]).map((section) => ({
          title: settingsSections[section].title,
          href: `${dashboardBase}/settings/${section}`,
        })),
      },
      {
        title: "Administration",
        href: `${dashboardBase}/admin`,
        items: [{ title: "Audit log", href: `${dashboardBase}/admin/audit` }],
      },
      {
        title: "Documentation",
        href: "https://nextjs.org/docs",
        external: true,
        icon: <BookOpenIcon />,
      },
    ],
  },
];

export const publicNavigation: NavLink[] = [
  { title: "Home", href: publicBase, match: "exact" },
  { title: "Features", href: `${publicBase}/features` },
  { title: "Pricing", href: `${publicBase}/pricing` },
  { title: "Docs", href: "https://nextjs.org/docs", external: true },
];

export const publicPages = {
  features: {
    title: "Features",
    description: "Server-first layouts, accessible navigation, and semantic design tokens.",
  },
  pricing: {
    title: "Pricing",
    description: "A static page used to demonstrate active navigation in the public layout.",
  },
} as const;
