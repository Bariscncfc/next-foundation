"use client";

import { MoreHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface DataTableRowActionsProps {
  /** Names the row for assistive technology, for example "Actions for Apollo". */
  readonly label: string;
  /** `DropdownMenuItem`s. The feature decides which actions the current user may see. */
  readonly children: ReactNode;
}

// Hiding an action is a convenience, not authorization: the backend must still reject requests the
// user is not allowed to make.
export function DataTableRowActions({ label, children }: DataTableRowActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label}>
          <MoreHorizontalIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
