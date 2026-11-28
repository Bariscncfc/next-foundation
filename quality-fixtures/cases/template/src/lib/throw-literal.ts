// expect: @typescript-eslint/only-throw-error
export function fail(): never {
  throw "boom";
}
