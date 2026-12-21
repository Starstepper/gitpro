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
  recentRepoPaths = addRecentRepository(recentRepoPaths, repoPath);
  try {
    const filePath = getRecentRepositoriesFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(recentRepoPaths, null, 2), 'utf8');
  } catch (error) {
    console.error('Failed to save recent repository history:', error);
  }
}

export async function getRecentRepositoryStates(): Promise<RepoRecentResult> {
  const repositories: RepoState[] = [];
  const validPaths: string[] = [];

  const snapshot = recentRepoPaths;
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
  }

  if (recentRepoPaths === snapshot && validPaths.length !== snapshot.length) {
    recentRepoPaths = validPaths;
    try {
      const filePath = getRecentRepositoriesFilePath();
      fs.writeFileSync(filePath, JSON.stringify(recentRepoPaths, null, 2), 'utf8');
    } catch (error) {
      console.error('Failed to update recent repository history:', error);
    }
  }

  return { ok: true, repositories };
}


export function getRecentRepositoryPaths(): readonly string[] {
  return recentRepoPaths;
}
