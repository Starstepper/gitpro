import path from 'path';
import type { RepoGetStateResult, RepoPickResult, RepoRecentResult } from '../shared/ipc';
import type { inspectGitRepository } from './gitRunner';
import type { RepositoryWatcher, watchRepository } from './repoWatcher';

interface SessionOptions {
  inspect: typeof inspectGitRepository;
  watch: typeof watchRepository;
  remember(repoPath: string): void;
  recentPaths(): readonly string[];
  onChanged(): void;
}

function pathKey(repoPath: string): string {
  return path.resolve(repoPath).toLowerCase();
}

export function createRepositorySession(options: SessionOptions) {
  let selectedPath: string | null = null;
  let watcher: RepositoryWatcher | null = null;
  let selectionId = 0;
  let watchId = 0;

  function select(repoPath: string | null): void {
    // A new selection can keep the same watcher, even while it is starting.
    if (selectedPath && repoPath && pathKey(selectedPath) === pathKey(repoPath)) {
      return;
    }
    const id = ++watchId;
    watcher?.close();
    watcher = null;
    selectedPath = repoPath;
    if (!repoPath) {
      return;
    }

    const onError = (error: unknown): void => {
      if (id === watchId) {
        console.error(`Repository watcher error for "${repoPath}":`, error);
      }
    };
    void options.watch(repoPath, () => {
      if (id === watchId) {
        options.onChanged();
      }
    }, onError).then((next) => {
      if (id !== watchId) {
        next.close();
        return;
      }
      watcher = next;
    }, onError);
  }

  async function open(id: number, repoPath: string): Promise<RepoPickResult> {
    const result = await options.inspect(repoPath);
    if (id !== selectionId) {
      return { ok: true, canceled: true };
    }
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    select(result.repo.repoPath);
    options.remember(result.repo.repoPath);
    return { ok: true, canceled: false, repo: result.repo };
  }

  return {
    get selectedPath() {
      return selectedPath;
    },
    async restore(readRecent: () => Promise<RepoRecentResult>): Promise<void> {
      const id = ++selectionId;
      const result = await readRecent();
      if (id !== selectionId) {
        return;
      }
      if (!result.ok) {
        console.error('Failed to restore recent repository history:', result.error);
        return;
      }
      select(result.repositories[0]?.repoPath ?? null);
    },
    async pick(chooseFolder: () => Promise<string | undefined>): Promise<RepoPickResult> {
      // Reserve the selection before opening the asynchronous native dialog.
      const id = ++selectionId;
      const folder = await chooseFolder();
      if (!folder || id !== selectionId) {
        return { ok: true, canceled: true };
      }
      return open(id, folder);
    },
    async openRecent(repoPath: unknown): Promise<RepoPickResult> {
      const id = ++selectionId;
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'Invalid recent repository path.' };
      }
      if (!options.recentPaths().some((candidate) => pathKey(candidate) === pathKey(repoPath))) {
        return { ok: false, error: 'This repository is no longer in recent history.' };
      }
      return open(id, repoPath);
    },
    async setTerminalCwd(cwd: unknown): Promise<RepoGetStateResult> {
      const id = ++selectionId;
      if (typeof cwd !== 'string' || !cwd.trim()) {
        return { ok: false, error: 'Terminal working directory is invalid.' };
      }
      const result = await options.inspect(cwd);
      if (!result.ok && result.reason !== 'not-repository') {
        if (id === selectionId) {
          select(null);
        }
        return { ok: false, error: result.error };
      }
      const repo = result.ok ? result.repo : null;
      if (id === selectionId) {
        select(repo?.repoPath ?? null);
        if (repo) {
          options.remember(repo.repoPath);
        }
      }
      return { ok: true, repo };
    },
    async getState(): Promise<RepoGetStateResult> {
      if (!selectedPath) {
        return { ok: true, repo: null };
      }
      const result = await options.inspect(selectedPath);
      return result.ok ? result : { ok: false, error: result.error };
    },
    destroy(): void {
      ++selectionId;
      select(null);
    },
  };
}
