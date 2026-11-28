// expect: clean
import type { User } from "@/types/user";

export async function getUsers(): Promise<User[]> {
  return [{ id: "1", name: "Ada" }];
}
