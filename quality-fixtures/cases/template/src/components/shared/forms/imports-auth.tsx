// expect: no-restricted-imports
import { usePermission } from "@/hooks/use-auth";

export const useBrokenFormPermission = usePermission;
