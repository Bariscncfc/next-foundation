import {
  CreditCardIcon,
  FolderKanbanIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  LockIcon,
  ShieldCheckIcon,
  SplitSquareHorizontalIcon,
} from "lucide-react";

import type { NavGroup } from "@/types/navigation";

export const authShowcaseNavigation: readonly NavGroup[] = [
  {
    title: "Authentication showcase",
    items: [
      {
        title: "Auth overview",
        href: "/showcase/auth",
        match: "exact",
        icon: <LayoutDashboardIcon />,
      },
      {
        title: "Sign-in screen",
        href: "/showcase/auth/login",
        icon: <KeyRoundIcon />,
      },
      {
        title: "Split auth layout",
        href: "/showcase/auth/split",
        icon: <SplitSquareHorizontalIcon />,
      },
    ],
  },
  {
    title: "Workspace",
    requireAuth: true,
    items: [
      {
        title: "Protected workspace",
        href: "/showcase/auth/protected",
        permissions: ["projects:read"],
        icon: <LockIcon />,
        items: [
          {
            title: "Project milestones (read)",
            href: "/showcase/auth/protected",
            match: "exact",
            permissions: ["projects:read"],
          },
          {
            title: "Create milestone (write)",
            href: "/showcase/auth/protected#write",
            permissions: ["projects:write"],
          },
          {
            title: "Billing controls",
            href: "/showcase/auth/protected#billing",
            permissions: ["billing:manage"],
            icon: <CreditCardIcon />,
          },
        ],
      },
      {
        title: "Team directory",
        permissions: ["members:manage"],
        icon: <FolderKanbanIcon />,
        items: [
          {
            title: "Manage members",
            href: "/showcase/auth/admin#members",
            permissions: ["members:manage"],
          },
        ],
      },
    ],
  },
  {
    title: "Administration",
    roles: ["admin"],
    items: [
      {
        title: "Audit & RBAC console",
        href: "/showcase/auth/admin",
        permissions: ["audit:read"],
        icon: <ShieldCheckIcon />,
      },
    ],
  },
];
