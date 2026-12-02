// expect: no-new-func, @typescript-eslint/no-implied-eval
export function compile(body: string): unknown {
  return Function(body);
}
