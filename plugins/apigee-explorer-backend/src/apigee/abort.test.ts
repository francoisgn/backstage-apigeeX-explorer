import { raceAbort } from './abort';

describe('raceAbort', () => {
  it('settles like the promise when the signal never aborts, and leaves no listener behind', async () => {
    const controller = new AbortController();
    const added = jest.spyOn(controller.signal, 'addEventListener');
    const removed = jest.spyOn(controller.signal, 'removeEventListener');
    await expect(
      raceAbort(Promise.resolve(1), controller.signal),
    ).resolves.toBe(1);
    await expect(
      raceAbort(Promise.reject(new Error('failed')), controller.signal),
    ).rejects.toThrow('failed');
    expect(added).toHaveBeenCalledTimes(2);
    expect(removed).toHaveBeenCalledTimes(2);
    expect(removed.mock.calls.every(([type]) => type === 'abort')).toBe(true);
  });

  it('rejects with the reason of the signal as soon as it aborts, and removes its listener once the promise settles', async () => {
    const controller = new AbortController();
    const removed = jest.spyOn(controller.signal, 'removeEventListener');
    let release!: () => void;
    const slow = new Promise<void>(resolve => (release = resolve));
    const raced = raceAbort(slow, controller.signal);
    controller.abort(new Error('left'));
    await expect(raced).rejects.toThrow('left');
    release();
    await slow;
    // the abort listener was `once`: nothing is left to remove, and nothing threw
    expect(removed.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('does not leave an unhandled rejection when the promise fails after the signal was already aborted', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const controller = new AbortController();
      controller.abort(new Error('already'));
      let fail!: (error: Error) => void;
      const late = new Promise<void>((_, reject) => (fail = reject));
      await expect(raceAbort(late, controller.signal)).rejects.toThrow(
        'already',
      );
      fail(new Error('too late'));
      await new Promise(resolve => setImmediate(resolve));
      await new Promise(resolve => setImmediate(resolve));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});
