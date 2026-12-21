import { describe, expect, it, vi } from 'vitest';
import type { Commit, ElectronAPI, GitLogResult } from '../../shared/ipc';
import { createCommitHistory } from './commitHistory';
import { layoutGraph } from './GraphLayout';
import { visibleEdges, visibleRange } from './visibleRange';

function commit(hash: string, parents: string[] = []): Commit {
  return {
    hash, shortHash: hash, parents, subject: hash, refs: [],
    authorName: 'Test', authorEmail: '', authorDate: '',
  };
}

function page(commits: Commit[], hasMore = false): Extract<GitLogResult, { ok: true }> {
  return { ok: true, commits, hasMore, isEmptyRepo: commits.length === 0 };
}

type GetLog = ElectronAPI['git']['getLog'];

describe('commit history', () => {
  it('retains older branch tips during paging and refreshes them even when rows stay the same', async () => {
    const tip = { name: 'team/topic', hash: 'old', kind: 'remote' as const };
    const first = commit('new');
    const second = commit('older');
    const getLog = vi.fn<GetLog>()
      .mockResolvedValueOnce({ ...page([first], true), branches: [tip] })
      .mockResolvedValueOnce(page([second], true))
      .mockResolvedValueOnce({ ...page([first, second], true), branches: [{ ...tip, hash: 'moved' }] });
    const history = createCommitHistory(getLog);
    await history.load('A', true);
    await history.load('A', false);
    expect(history.branches).toEqual([tip]);
    expect(await history.load('A', true)).toMatchObject({ unchanged: true });
    expect(history.branches[0].hash).toBe('moved');
    history.clear();
    expect(history.branches).toEqual([]);
  });

  it('keeps loaded rows on refresh and detects moved tags and branches beyond page one', async () => {
    const first = Array.from({ length: 500 }, (_, i) => commit(String(i)));
    const all = [...first, commit('500')];
    const tagged = { ...commit('500'), refs: [{ kind: 'tag' as const, name: 'v1' }] };
    const branched = { ...commit('500'), refs: [{ kind: 'branch' as const, name: 'topic' }] };
    const getLog = vi.fn<GetLog>()
      .mockResolvedValueOnce(page(first, true))
      .mockResolvedValueOnce(page([commit('500')]))
      .mockResolvedValueOnce(page(all))
      .mockResolvedValueOnce(page([...first, tagged]))
      .mockResolvedValueOnce(page([...first, branched]))
      .mockResolvedValueOnce(page([commit('new')]));
    const history = createCommitHistory(getLog);
    await history.load('A', true);
    await history.load('A', false);
    const previous = history.commits;
    expect(await history.load('A', true)).toMatchObject({ sameRows: true, unchanged: true });
    expect(history.commits).toBe(previous);
    expect(getLog).toHaveBeenLastCalledWith({ repoPath: 'A', skip: 0, limit: 501 });
    for (const updated of [tagged, branched]) {
      expect(await history.load('A', true)).toMatchObject({ sameRows: true, unchanged: false });
      expect(history.commits[500]).toEqual(updated);
    }
    expect(await history.load('A', true)).toMatchObject({ sameRows: false, unchanged: false });
  });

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

  it('keeps the previous history if a later part of a capped refresh fails', async () => {
    const first = Array.from({ length: 500 }, (_, i) => commit(String(i)));
    const getLog = vi.fn<GetLog>()
      .mockResolvedValueOnce(page(first, true))
      .mockResolvedValueOnce(page([commit('500')]))
      .mockResolvedValueOnce(page([commit('new'), ...first.slice(1)], true))
      .mockResolvedValueOnce({ ok: false, error: 'failed' });
    const history = createCommitHistory(getLog);
    await history.load('A', true);
    await history.load('A', false);
    expect(await history.load('A', true)).toEqual({ ok: false, error: 'failed' });
    expect(getLog).toHaveBeenLastCalledWith({ repoPath: 'A', skip: 500, limit: 1 });
    expect(history.commits).toEqual([...first, commit('500')]);
    expect(history.isLoading).toBe(false);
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

it('matches a full edge scan including connections spanning the viewport', () => {
  const commits = Array.from({ length: 600 }, (_, i) =>
    commit(String(i), i === 599 ? [] : [String(i + 1)]));
  commits[2].parents.push('598', '502');
  commits[34].parents.push('400');
  const { edges } = layoutGraph(commits);
  for (let start = 0; start < commits.length; start += 11) {
    const end = Math.min(start + 36, commits.length);
    expect([...visibleEdges(edges, start, end)]).toEqual(
      edges.filter(edge => edge.fromRow < end && edge.toRow >= start),
    );
  }
});
