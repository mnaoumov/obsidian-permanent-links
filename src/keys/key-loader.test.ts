import { noopAsync } from '@mnaoumov/typescript-lib/function';
import {
  describe,
  expect,
  it,
  vi
} from 'vitest';

import { KeyLoader } from './key-loader.ts';

interface LoaderFixture {
  readonly loader: KeyLoader;
  readonly onFailed: ReturnType<typeof vi.fn<(error: unknown) => void>>;
  readonly onLoaded: ReturnType<typeof vi.fn<() => Promise<void>>>;
  readonly reportError: ReturnType<typeof vi.fn<(error: unknown) => void>>;
}

function createLoader(runLoad: () => Promise<void>): LoaderFixture {
  const onFailed = vi.fn<(error: unknown) => void>();
  const onLoaded = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const reportError = vi.fn<(error: unknown) => void>();
  const loader = new KeyLoader({ onFailed, onLoaded, reportError, runLoad });
  return { loader, onFailed, onLoaded, reportError };
}

describe('KeyLoader', () => {
  it('holds events while loading and replays them in arrival order before reporting loaded', async () => {
    const order: string[] = [];
    let finishLoad: (() => void) | undefined;
    const { loader, onLoaded } = createLoader(() =>
      new Promise<void>((resolve) => {
        finishLoad = resolve;
      })
    );
    onLoaded.mockImplementation(() => {
      order.push('loaded');
      return noopAsync();
    });
    const loading = loader.load();
    expect(loader.load()).toBe(loading);
    await loader.handle(() => {
      order.push('first');
      return noopAsync();
    });
    await loader.handle(async () => {
      order.push('second');
      // An event that arrives during the replay runs after the ones already held.
      await loader.handle(() => {
        order.push('during replay');
        return noopAsync();
      });
    });
    expect(order).toEqual([]);
    finishLoad?.();
    expect(await loading).toBe(true);
    expect(order).toEqual(['first', 'second', 'during replay', 'loaded']);
    await loader.handle(() => {
      order.push('live');
      return noopAsync();
    });
    expect(order.at(-1)).toBe('live');
    expect(await loader.load()).toBe(true);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it('reports a failed load once per attempt, keeps the held events and replays them after a successful retry', async () => {
    const error = new Error('File system operation timed out');
    const runLoad = vi.fn<() => Promise<void>>().mockRejectedValueOnce(error).mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
    const { loader, onFailed, onLoaded } = createLoader(runLoad);
    const action = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    expect(await loader.load()).toBe(false);
    await loader.handle(action);
    expect(await loader.load()).toBe(false);
    expect(onFailed).toHaveBeenCalledTimes(2);
    expect(onFailed).toHaveBeenCalledWith(error);
    expect(action).not.toHaveBeenCalled();
    expect(onLoaded).not.toHaveBeenCalled();
    expect(await loader.load()).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it('reports a replayed event that fails and carries on with the next one', async () => {
    const { loader, reportError } = createLoader(() => noopAsync());
    const error = new Error('replay failed');
    const next = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    await loader.handle(() => Promise.reject(error));
    await loader.handle(next);
    expect(await loader.load()).toBe(true);
    expect(reportError).toHaveBeenCalledWith(error);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
