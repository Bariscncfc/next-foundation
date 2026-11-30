// expect: no-restricted-imports
import { hasRole } from "@/lib/auth/permissions";

export const brokenFormRoleCheck = hasRole;
