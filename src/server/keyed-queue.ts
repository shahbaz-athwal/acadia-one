/** Runs tasks with the same key one after another, in the order they came. */
export class KeyedQueue {
  private readonly lines = new Map<
    string,
    { last: Promise<unknown>; length: number }
  >();

  /** How many tasks with this key are running or waiting. */
  length(key: string) {
    return this.lines.get(key)?.length ?? 0;
  }

  async run<Value>(key: string, task: () => Promise<Value>): Promise<Value> {
    const line = this.lines.get(key) ?? { last: Promise.resolve(), length: 0 };
    const before = line.last;
    const { promise, resolve } = Promise.withResolvers<null>();

    line.last = promise;
    line.length += 1;
    this.lines.set(key, line);
    await before;

    try {
      return await task();
    } finally {
      resolve(null);
      line.length -= 1;

      if (line.length === 0) {
        this.lines.delete(key);
      }
    }
  }
}
