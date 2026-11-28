// expect: @typescript-eslint/no-explicit-any
export function parse(value: any): unknown {
  return value;
}
