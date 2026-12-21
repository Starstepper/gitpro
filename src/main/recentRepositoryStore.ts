import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import type { RepoRecentResult, RepoState } from '../shared/ipc';
import { inspectGitRepository } from './gitRunner';
import {
  addRecentRepository,
  MAX_RECENT_REPOSITORIES,
} from './recentRepositories';

let recentRepoPaths: string[] = [];
let scan: { paths: string[]; result: Promise<RepoRecentResult> } | undefined;

function getRecentRepositoriesFilePath(): string {
  return path.join(app.getPath('userData'), 'recent-repositories.json');
}

export function loadRecentRepositoryPaths(): void {
  try {
    const contents = fs.readFileSync(getRecentRepositoriesFilePath(), 'utf8');
    const parsed: unknown = JSON.parse(contents);
    if (
      !Array.isArray(parsed) ||
      !parsed.every((repoPath): repoPath is string => typeof repoPath === 'string')
    ) {
      throw new Error('Recent repository history has an invalid format.');
    }
    recentRepoPaths = parsed.slice(0, MAX_RECENT_REPOSITORIES);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      recentRepoPaths = [];
      return;
    }
    console.error('Failed to load recent repository history:', error);
    recentRepoPaths = [];
  }
}

export function rememberRepository(repoPath: string): void {
  const next = addRecentRepository(recentRepoPaths, repoPath);
  if (next.length === recentRepoPaths.length && next.every((path, i) => path === recentRepoPaths[i])) {
    return;
  }
  recentRepoPaths = next;
  try {
    const filePath = getRecentRepositoriesFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(recentRepoPaths, null, 2), 'utf8');
  } catch (error) {
    console.error('Failed to save recent repository history:', error);
  }
}

async function inspectRecent(
  snapshot: string[],
  onFirst?: (repo: RepoState) => void,
): Promise<RepoRecentResult> {
  const repositories: RepoState[] = [];
  const validPaths: string[] = [];

  for (const repoPath of snapshot) {
    const inspection = await inspectGitRepository(repoPath);
    if (!inspection.ok) {
      if (inspection.reason === 'git-not-found') {
        return { ok: false, error: inspection.error };
      }
      continue;
    }
    repositories.push(inspection.repo);
    validPaths.push(inspection.repo.repoPath);
    if (repositories.length === 1) {
      onFirst?.(inspection.repo);
    }
  }

  if (recentRepoPaths === snapshot && validPaths.length !== snapshot.length) {
    recentRepoPaths = validPaths;
    if (scan?.paths === snapshot) {
      scan.paths = validPaths;
    }
    try {
      const filePath = getRecentRepositoriesFilePath();
      fs.writeFileSync(filePath, JSON.stringify(recentRepoPaths, null, 2), 'utf8');
    } catch (error) {
      console.error('Failed to update recent repository history:', error);
    }
  }

  return { ok: true, repositories };
}

// Restore selection after the first valid repository. The menu consumes the
// full scan even if it finishes before the renderer connects.
export function restoreFirstRecentRepository(): Promise<RepoRecentResult> {
  return new Promise((resolve, reject) => {
    const paths = recentRepoPaths;
    const result = inspectRecent(paths, (repo) => resolve({ ok: true, repositories: [repo] }));
    scan = { paths, result };
    result.then(resolve, reject);
  });
}

export async function getRecentRepositoryStates(): Promise<RepoRecentResult> {
  if (!scan || scan.paths !== recentRepoPaths) {
    scan = { paths: recentRepoPaths, result: inspectRecent(recentRepoPaths) };
  }
  const active = scan;
  try {
    return await active.result;
  } finally {
    if (scan === active) {
      scan = undefined;
    }
  }
}

export function getRecentRepositoryPaths(): readonly string[] {
  return recentRepoPaths;
}
