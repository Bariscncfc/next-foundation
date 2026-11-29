// expect: no-restricted-imports
import { filterNavigationByAccess } from "@/lib/auth/navigation";

export const brokenLayoutNav = filterNavigationByAccess([], null);
