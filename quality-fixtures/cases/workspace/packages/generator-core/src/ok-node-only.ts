// expect: clean
import { join } from "node:path";

export const sibling = (): string => join("a", "b");
