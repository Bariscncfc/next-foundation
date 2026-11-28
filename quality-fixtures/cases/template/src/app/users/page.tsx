// expect: clean
import { UserList } from "@/features/users";
import { getUsers } from "@/features/users/server";

export default async function UsersPage() {
  const users = await getUsers();
  return (
    <>
      <UserList />
      <p>{users.length}</p>
    </>
  );
}
