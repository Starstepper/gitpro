import path from 'path';
import { beforeEach, expect, it, vi } from 'vitest';
import type { InspectRepoResult } from './gitRunner';
import { inspectGitRepository } from './gitRunner';
import {
  getRecentRepositoryPaths,
  getRecentRepositoryStates,
  loadRecentRepositoryPaths,
  rememberRepository,
  restoreFirstRecentRepository,
} from './recentRepositoryStore';

const files = vi.hoisted(() => ({ readFileSync: vi.fn(), writeFileSync: vi.fn(), mkdirSync: vi.fn() }));
vi.mock('fs', () => ({ default: files }));
vi.mock('electron', () => ({ app: { getPath: () => 'profile' } }));
vi.mock('./gitRunner', () => ({ inspectGitRepository: vi.fn() }));

const a = path.resolve('A');
const b = path.resolve('B');
const inspect = vi.mocked(inspectGitRepository);
function repo(repoPath: string) {
  return { repoPath, repoName: path.basename(repoPath), branch: 'main', isDetachedHead: false, isEmptyRepo: false };
}

beforeEach(() => {
  vi.resetAllMocks();
  files.readFileSync.mockReturnValue(JSON.stringify([a, b]));
  loadRecentRepositoryPaths();
});

it('restores A immediately and shares the pending scan of B with the menu', async () => {
  let finish!: (value: InspectRepoResult) => void;
  inspect.mockResolvedValueOnce({ ok: true, repo: repo(a) })
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const first = await restoreFirstRecentRepository();
  expect(first).toEqual({ ok: true, repositories: [repo(a)] });
  rememberRepository(a);
  const menus = [getRecentRepositoryStates(), getRecentRepositoryStates()];
  finish({ ok: true, repo: repo(b) });
  for (const result of await Promise.all(menus)) {
    expect(result).toEqual({ ok: true, repositories: [repo(a), repo(b)] });
  }
  expect(inspect.mock.calls).toEqual([[a], [b]]);
  expect(files.writeFileSync).not.toHaveBeenCalled();
});

it('skips a deleted folder and reuses the completed scan after pruning', async () => {
  inspect.mockResolvedValueOnce({ ok: false, error: 'gone', reason: 'missing-directory' })
    .mockResolvedValueOnce({ ok: true, repo: repo(b) });
  expect(await restoreFirstRecentRepository()).toEqual({ ok: true, repositories: [repo(b)] });
  expect(await getRecentRepositoryStates()).toEqual({ ok: true, repositories: [repo(b)] });
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(getRecentRepositoryPaths()).toEqual([b]);
  expect(files.writeFileSync).toHaveBeenCalledOnce();
});

it('preserves recent paths if Git itself is missing', async () => {
  inspect.mockResolvedValue({ ok: false, error: 'no git', reason: 'git-not-found' });
  expect(await restoreFirstRecentRepository()).toEqual({ ok: false, error: 'no git' });
  expect(await getRecentRepositoryStates()).toEqual({ ok: false, error: 'no git' });
  expect(inspect).toHaveBeenCalledOnce();
  expect(getRecentRepositoryPaths()).toEqual([a, b]);
  expect(files.writeFileSync).not.toHaveBeenCalled();
});

it('does not let a stale scan overwrite a newly selected path', async () => {
  inspect.mockResolvedValue({ ok: false, reason: 'not-repository', error: 'not a repo' });
  const result = getRecentRepositoryStates();
  rememberRepository(b);
  await result;
  expect(getRecentRepositoryPaths()).toEqual([b, a]);
  expect(files.writeFileSync).toHaveBeenCalledOnce();
});
