// expect: no-restricted-imports
import { usePermission } from "@/hooks/use-rbac";

export const useBrokenFormPermission = usePermission;
