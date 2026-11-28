// expect: @typescript-eslint/no-non-null-assertion
const map = new Map<string, string>();

export const value = map.get("a")!;
