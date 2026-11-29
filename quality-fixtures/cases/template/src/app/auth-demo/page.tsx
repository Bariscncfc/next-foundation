// expect: clean
import { requirePermission } from "@/lib/auth/server/authorization";

export default async function AuthProtectedDemoPage() {
  const session = await requirePermission("users:read", {
    onUnauthenticated: "redirect",
    returnTo: "/auth-demo",
  });
  return <p>{session.user.id}</p>;
}
