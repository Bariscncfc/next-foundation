// expect: clean
import { Button } from "@/components/ui/button";
import type { User } from "@/types/user";

import { getUsers } from "../api/get-users";

export async function UserList() {
  const users: User[] = await getUsers();
  return (
    <ul>
      {users.map((user) => (
        <li key={user.id}>
          {user.name}
          <Button>Edit</Button>
        </li>
      ))}
    </ul>
  );
}
