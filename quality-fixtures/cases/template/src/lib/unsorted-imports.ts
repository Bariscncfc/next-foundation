// expect: simple-import-sort/imports
import type { User } from "@/types/user";
import { join } from "node:path";

export const label = (user: User): string => join(user.id);
