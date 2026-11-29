// expect: clean
import { serverApi } from "@/lib/api/server";

export default async function Page() {
  const users = await serverApi.get<string[]>("/users", { cache: "no-store" });
  return <p>{users.length}</p>;
}
