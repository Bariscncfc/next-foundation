// expect: @typescript-eslint/no-misused-promises
const ready = Promise.resolve(true);

export function check(): string {
  if (ready) {
    return "yes";
  }
  return "no";
}
