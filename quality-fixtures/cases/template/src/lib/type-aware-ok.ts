// expect: clean
async function load(): Promise<string> {
  return Promise.resolve("ok");
}

export async function run(): Promise<void> {
  const value = await load();
  void load();
  load().catch((error: unknown) => {
    throw error instanceof Error ? error : new Error(String(error));
  });
  if (value.length === 0) {
    throw new Error("empty");
  }
}
