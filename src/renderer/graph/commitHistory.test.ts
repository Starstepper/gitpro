import { describe, expect, it, vi } from 'vitest';
import type { Commit, ElectronAPI, GitLogResult } from '../../shared/ipc';
import { createCommitHistory } from './commitHistory';
import { layoutGraph } from './GraphLayout';
import { visibleRange } from './visibleRange';

function commit(hash: string, parents: string[] = []): Commit {
  return {
    hash, shortHash: hash, parents, subject: hash, refs: [],
    authorName: 'Test', authorEmail: '', authorDate: '',
  };
}

function page(commits: Commit[], hasMore = false): GitLogResult {
  return { ok: true, commits, hasMore, isEmptyRepo: commits.length === 0 };
}

type GetLog = ElectronAPI['git']['getLog'];

describe('commit history', () => {
  it('connects both merge parents across the 500/501 boundary without duplicate requests', async () => {
    const first = Array.from({ length: 499 }, (_, i) => commit(String(i), [String(i + 1)]));
    first.push(commit('499', ['500', '501']));
    const getLog = vi.fn<GetLog>()
      .mockResolvedValueOnce(page(first, true))
      .mockResolvedValueOnce(page([commit('500'), commit('501')]));
    const history = createCommitHistory(getLog);
    await history.load('A', true);
    expect(history.commits).toHaveLength(500);
    expect(history.hasMore).toBe(true);
    await Promise.all([history.load('A', false), history.load('A', false)]);
    await history.load('A', false);
    expect(getLog.mock.calls).toEqual([
      [{ repoPath: 'A', limit: 500, skip: 0 }],
      [{ repoPath: 'A', limit: 500, skip: 500 }],
    ]);
    const graph = layoutGraph(history.commits);
    expect(graph.edges.filter(edge => edge.fromRow === 499).map(edge => edge.toRow))
      .toEqual([500, 501]);
    expect(history.hasMore).toBe(false);
  });

  it('retains existing commits on error and clears them for an empty history', async () => {
    const getLog = vi.fn<GetLog>()
      .mockResolvedValueOnce(page([commit('a')], true))
      .mockResolvedValueOnce({ ok: false, error: 'failed' })
      .mockResolvedValueOnce(page([]));
    const history = createCommitHistory(getLog);
    await history.load('A', true);
    expect(await history.load('A', false)).toEqual({ ok: false, error: 'failed' });
    expect(history.commits).toEqual([commit('a')]);
    expect(history.isLoading).toBe(false);
    await history.load('A', true);
    expect(history.commits).toEqual([]);
    expect(history.hasMore).toBe(false);
  });

  it.each([page([commit('old')]), { ok: false, error: 'late' } as const])(
    'ignores a late result after replacement (%#)', async (result) => {
      let resolve!: (value: GitLogResult) => void;
      const getLog = vi.fn<GetLog>()
        .mockReturnValueOnce(new Promise(done => { resolve = done; }))
        .mockResolvedValueOnce(page([commit('new')]));
      const history = createCommitHistory(getLog);
      const old = history.load('A', true);
      await history.load('B', true);
      resolve(result);
      expect(await old).toBeUndefined();
      expect(history.commits).toEqual([commit('new')]);
    },
  );

  it('invalidates pending reads when leaving a repository', async () => {
    const history = createCommitHistory(async () => page([commit('old')]));
    const pending = history.load('A', true);
    history.clear();
    expect(await pending).toBeUndefined();
    expect(history.commits).toEqual([]);
  });
});

it('bounds overscan by loaded rows and includes a partially visible row', () => {
  expect(visibleRange(0, 0, 32)).toMatchObject({ visibleStart: 0, visibleEnd: 0 });
  expect(visibleRange(501, 490 * 32 + 1, 64)).toEqual({
    visibleStart: 482, visibleEnd: 501, visibleTop: 482 * 32, visibleHeight: 19 * 32,
  });
});
