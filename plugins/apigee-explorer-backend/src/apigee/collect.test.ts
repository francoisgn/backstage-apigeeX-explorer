import { collectInventory } from './collect';
import type { Reads } from './reads';

describe('collectInventory, its resources', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([0, -1, 1.5])(
    'fails on an invalid concurrency (%p) with no timer armed and no listener left on the caller signal',
    async concurrency => {
      const caller = new AbortController();
      const added = jest.spyOn(caller.signal, 'addEventListener');
      const removed = jest.spyOn(caller.signal, 'removeEventListener');
      await expect(
        collectInventory(
          {
            reads: {} as Reads,
            now: () => new Date(0),
            runTimeoutMs: 600_000,
            concurrency,
          },
          'my-org',
          ['env-dev'],
          { signal: caller.signal },
        ),
      ).rejects.toThrow(/concurrency/);
      expect(jest.getTimerCount()).toBe(0);
      expect(added.mock.calls.length).toBe(removed.mock.calls.length);
    },
  );
});
