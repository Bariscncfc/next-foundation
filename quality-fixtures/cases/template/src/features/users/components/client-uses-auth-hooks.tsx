// expect: clean
"use client";

import { PermissionGuard } from "@/components/shared/auth/permission-guard";
import { useAuth, usePermission } from "@/hooks/use-auth";

export function ClientAuthWidget() {
  const { user } = useAuth();
  const canEdit = usePermission("users:write");
  return (
    <PermissionGuard permission="users:read" fallback={<p>No access</p>}>
      <p>
        {user?.name ?? "Guest"} ({canEdit ? "editor" : "viewer"})
      </p>
    </PermissionGuard>
  );
}
