// expect: @typescript-eslint/await-thenable
export async function value(): Promise<number> {
  return await 1;
}
