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
        try {
          if (this.failure) throw this.failure.error;
          resolve(await task());
        } catch (error) {
          this.failure ??= { error };
          reject(error);
        } finally {
          // The slot goes to the next waiter, started from a fresh microtask: a failed run would otherwise start
          // every queued task from the one before it, one stack frame chain per task.
          const next = this.waiting.shift();
          // (a promise job, not `queueMicrotask`: Jest's fake timers replace that one and would stall the pool)
          if (next) void Promise.resolve().then(next);
          else this.active--;
        }
      };
      if (this.active < this.limit) {
        this.active++;
        void start();
      } else this.waiting.push(() => void start());
    });
  }
}
