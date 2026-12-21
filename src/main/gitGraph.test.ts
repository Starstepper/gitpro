import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { expect, it } from 'vitest';
import { readGitLog } from './gitRunner';

it('reads all local and remote histories, tracking status and detached HEAD across pages', async () => {
  const repo = mkdtempSync(path.join(tmpdir(), 'git-pro-graph-'));
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))),
    GIT_DIR: path.join(repo, '.git'),
    GIT_WORK_TREE: repo,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: path.join(repo, 'empty-config'),
  };
  function git(...args: string[]): string {
    return execFileSync('git', [
      '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args,
    ], { cwd: repo, env, input: '', encoding: 'utf8', windowsHide: true }).trim();
  }

  try {
    git('init', '-q', '-b', 'main');
    expect(await readGitLog(repo)).toMatchObject({ ok: true, isEmptyRepo: true, commits: [] });
    const tree = git('mktree');
    const base = git('commit-tree', tree, '-m', 'base');
    const local = git('commit-tree', tree, '-p', base, '-m', 'local');
    const remote = git('commit-tree', tree, '-p', base, '-m', 'remote');
    const island = git('commit-tree', tree, '-m', 'other root');
    const extra = git('commit-tree', tree, '-m', 'unrelated');
    git('update-ref', 'refs/remotes/team/topic', island);
    expect(await readGitLog(repo)).toMatchObject({
      ok: true, isEmptyRepo: false, commits: [{ hash: island }],
    });

    git('remote', 'add', 'origin', '.');
    git('update-ref', 'refs/remotes/origin/main', remote);
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    git('update-ref', 'refs/heads/main', local);
    git('update-ref', 'refs/heads/topic', island);
    git('update-ref', 'refs/tags/unrelated', extra);
    git('update-ref', 'refs/stash', extra);
    git('config', 'branch.main.remote', 'origin');
    git('config', 'branch.main.merge', 'refs/heads/main');

    const all = await readGitLog(repo);
    if (!all.ok) throw new Error(all.error);
    expect(all.commits.map(c => c.hash).sort()).toEqual([base, local, remote, island].sort());
    expect(all.commits.find(c => c.hash === local)?.refs).toEqual([
      { name: 'main', kind: 'branch', isHeadTarget: true },
    ]);
    expect(all.commits.find(c => c.hash === remote)?.refs).toEqual([
      { name: 'origin/main', kind: 'remote' },
    ]);
    expect(all.commits.find(c => c.hash === island)?.refs.map(r => r.name).sort())
      .toEqual(['team/topic', 'topic']);
    expect(all.branches).toHaveLength(4);
    expect(all.branches?.find(b => b.name === 'main')?.upstream)
      .toEqual({ name: 'origin/main', ahead: 1, behind: 1, gone: false });
    expect(await readGitLog(repo, 2)).toMatchObject({
      commits: all.commits.slice(0, 2), hasMore: true, branches: all.branches,
    });
    expect(await readGitLog(repo, 2, 2)).toMatchObject({
      commits: all.commits.slice(2), hasMore: false, branches: undefined,
    });

    git('update-ref', '--no-deref', 'HEAD', extra);
    const detached = await readGitLog(repo);
    if (!detached.ok) throw new Error(detached.error);
    expect(detached.commits).toHaveLength(5);
    expect(detached.commits.find(c => c.hash === extra)?.refs)
      .toContainEqual({ kind: 'head', name: 'HEAD', isHeadTarget: true });
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}, 15000);
