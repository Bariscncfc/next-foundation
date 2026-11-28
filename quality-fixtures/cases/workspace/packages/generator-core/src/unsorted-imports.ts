// expect: simple-import-sort/imports
import { sibling } from "./ok-node-only";
import { join } from "node:path";

export const unsorted = [join, sibling];
