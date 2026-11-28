// expect: clean
import type { ReactNode } from "react";

import { cn } from "@/utils/cn";

export function Button({ children }: { children: ReactNode }) {
  return (
    <button type="button" className={cn("rounded-md")}>
      {children}
    </button>
  );
}
