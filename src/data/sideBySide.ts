/** Does something with each of these, a few at a time. */
export async function sideBySide<T>(all: readonly T[], most: number, work: (one: T) => Promise<unknown>) {
  const waiting = [...all];
  const next = async (): Promise<void> => {
    if (waiting.length === 0) return;
    await work(waiting.shift()!);
    return next();
  };
  await Promise.all(Array.from({ length: most }, next));
}
