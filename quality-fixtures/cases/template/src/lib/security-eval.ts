// expect: no-eval
export function evaluate(source: string): unknown {
  return eval(source);
}
