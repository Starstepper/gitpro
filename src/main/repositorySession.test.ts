import { describe, expect, it, vi } from 'vitest';
import type { InspectRepoResult } from './gitRunner';
import type { RepositoryWatcher, watchRepository } from './repoWatcher';
import { createRepositorySession } from './repositorySession';

function repo(repoPath: string) {
  return { repoPath, repoName: repoPath, branch: 'main', isDetachedHead: false, isEmptyRepo: false };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function setup() {
  const inspect = vi.fn(async (path: string): Promise<InspectRepoResult> =>
    ({ ok: true, repo: repo(path) }));
  const close = vi.fn();
  const watch = vi.fn<typeof watchRepository>().mockResolvedValue({ close });
  const remember = vi.fn();
  const onChanged = vi.fn();
  const session = createRepositorySession({
    inspect, watch, remember, onChanged, recentPaths: () => ['A', 'B'],
  });
  return { session, inspect, watch, close, remember, onChanged };
}

describe('repository session', () => {
  it('ignores a slow terminal inspection after a recent repository was selected', async () => {
    const { session, inspect, watch, remember } = setup();
    const a = deferred<InspectRepoResult>();
    inspect.mockReturnValueOnce(a.promise);
    const pending = session.setTerminalCwd('A');
    await session.openRecent('B');
    a.resolve({ ok: true, repo: repo('A') });
    await pending;
    expect(session.selectedPath).toBe('B');
    expect(remember.mock.calls).toEqual([['B']]);
    expect(watch.mock.calls.map(([path]) => path)).toEqual(['B']);
  });

  it('reserves the choice before waiting for a folder dialog or restored list', async () => {
    const { session, inspect } = setup();
    const folder = deferred<string>();
    const restore = deferred<{ ok: true; repositories: ReturnType<typeof repo>[] }>();
    const startup = session.restore(() => restore.promise);
    const pick = session.pick(() => folder.promise);
    await session.setTerminalCwd('B');
    folder.resolve('A');
    restore.resolve({ ok: true, repositories: [repo('A')] });
    await Promise.all([startup, pick]);
    expect(session.selectedPath).toBe('B');
    expect(inspect.mock.calls).toEqual([['B']]);
  });

  it('never restores a previous selection from a status read', async () => {
    const { session, inspect, close } = setup();
    await session.pick(async () => 'A');
    const a = deferred<InspectRepoResult>();
    inspect.mockReturnValueOnce(a.promise);
    const read = session.getState();
    inspect.mockResolvedValueOnce({ ok: false, reason: 'not-repository', error: 'outside' });
    await session.setTerminalCwd('outside');
    a.resolve({ ok: true, repo: repo('A') });
    await read;
    expect(session.selectedPath).toBeNull();
    expect(close).toHaveBeenCalledOnce();
    expect(await session.getState()).toEqual({ ok: true, repo: null });
  });

  it('closes late watchers and only forwards events from the active one', async () => {
    const { session, watch, onChanged, close } = setup();
    const a = deferred<RepositoryWatcher>();
    const closeA = vi.fn();
    watch.mockReturnValueOnce(a.promise);
    await session.openRecent('A');
    await session.setTerminalCwd('B');
    await session.setTerminalCwd('b');
    expect(watch).toHaveBeenCalledTimes(2);
    a.resolve({ close: closeA });
    await a.promise;
    expect(closeA).toHaveBeenCalledOnce();
    watch.mock.calls[0][1]();
    expect(onChanged).not.toHaveBeenCalled();
    watch.mock.calls[1][1]();
    expect(onChanged).toHaveBeenCalledOnce();
    session.destroy();
    expect(close).toHaveBeenCalledOnce();
    watch.mock.calls[1][1]();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('preserves the current watcher on cancel and invalid recent paths', async () => {
    const { session, close } = setup();
    await session.openRecent('A');
    await session.pick(async () => undefined);
    expect((await session.openRecent('unknown')).ok).toBe(false);
    expect(session.selectedPath).toBe('A');
    expect(close).not.toHaveBeenCalled();
  });
});
