// expect: no-restricted-imports
import { useQueryClient } from "@tanstack/react-query";

export const useBrokenFormCache = useQueryClient;
