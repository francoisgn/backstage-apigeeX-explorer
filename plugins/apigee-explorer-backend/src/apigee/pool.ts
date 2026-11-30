/**
 * Runs tasks at most `limit` at a time, in the order they are submitted. The first task that rejects stops the pool:
 * tasks still waiting are not started and reject with that same error, so a failed run issues no further request.
 * A task whose failure is expected must catch it itself. Tasks must not submit tasks to the pool they run in.
 */
export class Pool {
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private failure: { error: unknown } | undefined;

  constructor(private readonly limit: number) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error(
        `The concurrency must be an integer of at least 1, got ${limit}`,
      );
    }
  }

  run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = async () => {
        this.active++;
        try {
          if (this.failure) throw this.failure.error;
          resolve(await task());
        } catch (error) {
          this.failure ??= { error };
          reject(error);
        } finally {
          this.active--;
          this.waiting.shift()?.();
        }
      };
      if (this.active < this.limit) void start();
      else this.waiting.push(() => void start());
    });
  }
}
