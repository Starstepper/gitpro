import { execFile } from 'child_process';
import { stat } from 'fs/promises';
import path from 'path';
import type {
  GitCommitDetailsResult,
  GitBranchesResult,
  GitDeleteBranchResult,
  GitLogResult,
  GitRemoteBranchesResult,
  RepoState,
} from '../shared/ipc';
import { parseGitLogOutput, parseGraphBranches } from './gitLogParser';

const GIT_LOG_FORMAT = '%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%D%x1f%s';
const DEFAULT_LOG_LIMIT = 500;
// A refresh can cover the already loaded history in one bounded request.
const MAX_LOG_LIMIT = 10_000;
const GIT_LOG_MAX_BUFFER = 16 * 1024 * 1024;

interface ExecGitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | string | null;
}

function runGit(
  args: readonly string[],
  cwd: string,
  trimStdout = true,
): Promise<ExecGitResult> {
  return new Promise((resolve) => {
    execFile(
      'git',
      [...args],
      {
        cwd,
        encoding: 'utf8',
        maxBuffer: GIT_LOG_MAX_BUFFER,
        // Keep upstream:track machine-readable even on localized installations.
        env: args[0] === 'for-each-ref' ? { ...process.env, LC_ALL: 'C' } : process.env,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const out = trimStdout ? stdout.trim() : stdout;
        if (!error) {
          resolve({
            ok: true,
            stdout: out,
            stderr: stderr.trim(),
            code: 0,
          });
          return;
        }

        const errWithCode = error as NodeJS.ErrnoException;
        resolve({
          ok: false,
          stdout: out,
          stderr: stderr.trim() || error.message,
          code: errWithCode.code ?? null,
        });
      },
    );
  });
}

export type InspectRepoResult =
  | { ok: true; repo: RepoState }
  | { ok: false; error: string; reason: 'not-repository' | 'git-not-found' | 'missing-directory' };

export async function inspectGitRepository(folderPath: string): Promise<InspectRepoResult> {
  const normalizedFolder = path.normalize(folderPath);
  const topLevel = await runGit(['rev-parse', '--show-toplevel'], normalizedFolder);

  if (!topLevel.ok) {
    if (topLevel.code === 'ENOENT') {
      // execFile reports ENOENT both for a missing executable and a missing cwd.
      const directory = await stat(normalizedFolder).catch(() => null);
      if (!directory?.isDirectory()) {
        return {
          ok: false,
          error: `Repository directory not found: "${normalizedFolder}".`,
          reason: 'missing-directory',
        };
      }
      return {
        ok: false,
        error: 'Git CLI ("git") was not found in PATH. Install Git for Windows and try again.',
        reason: 'git-not-found',
      };
    }

    return {
      ok: false,
      error: `"${normalizedFolder}" is not inside a Git repository.`,
      reason: 'not-repository',
    };
  }

  const repoPath = path.normalize(topLevel.stdout);
  const repoName = path.basename(repoPath) || repoPath;

  const headResult = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], repoPath);
  if (headResult.ok) {
    if (headResult.stdout === 'HEAD') {
      return {
        ok: true,
        repo: {
          repoPath,
          repoName,
          branch: null,
          isDetachedHead: true,
          isEmptyRepo: false,
        },
      };
    }

    return {
      ok: true,
      repo: {
        repoPath,
        repoName,
        branch: headResult.stdout,
        isDetachedHead: false,
        isEmptyRepo: false,
      },
    };
  }

  if (headResult.code === 'ENOENT') {
    return {
      ok: false,
      error: 'Git CLI ("git") was not found in PATH.',
      reason: 'git-not-found',
    };
  }

  // Empty repositories have no commits yet, so HEAD does not resolve as a revision.
  const symbolicResult = await runGit(['symbolic-ref', '--short', 'HEAD'], repoPath);
  if (symbolicResult.ok && symbolicResult.stdout.length > 0) {
    return {
      ok: true,
      repo: {
        repoPath,
        repoName,
        branch: symbolicResult.stdout,
        isDetachedHead: false,
        isEmptyRepo: true,
      },
    };
  }

  return {
    ok: true,
    repo: {
      repoPath,
      repoName,
      branch: null,
      isDetachedHead: true,
      isEmptyRepo: true,
    },
  };
}

export async function readGitLog(
  repoPath: string,
  limit = DEFAULT_LOG_LIMIT,
  skip = 0,
): Promise<GitLogResult> {
  const normalizedRepo = path.normalize(repoPath);
  const safeLimit = Math.min(MAX_LOG_LIMIT, Math.max(1, Math.floor(limit)));
  const safeSkip = Math.max(0, Math.floor(skip));

  const logResult = await runGit(
    [
      'log',
      '--ignore-missing',
      'HEAD',
      '--branches',
      '--remotes',
      '--date-order',
      '--decorate=full',
      '--decorate-refs=HEAD',
      '--decorate-refs=refs/heads',
      '--decorate-refs=refs/remotes',
      '--decorate-refs-exclude=refs/remotes/*/HEAD',
      '--decorate-refs=refs/tags',
      `--max-count=${safeLimit + 1}`,
      `--skip=${safeSkip}`,
      '-z',
      `--format=${GIT_LOG_FORMAT}`,
      '--',
    ],
    normalizedRepo,
    false,
  );

  if (!logResult.ok) {
    if (logResult.code === 'ENOENT') {
      return {
        ok: false,
        error: 'Git CLI ("git") was not found in PATH.',
      };
    }

    const workTree = await runGit(['rev-parse', '--is-inside-work-tree'], normalizedRepo);
    if (!workTree.ok) {
      return {
        ok: false,
        error: `"${normalizedRepo}" is not a Git repository.`,
      };
    }

    return {
      ok: false,
      error: logResult.stderr || 'Failed to read git commit history.',
    };
  }

  const parsed = parseGitLogOutput(logResult.stdout);
  const hasMore = parsed.length > safeLimit;
  const commits = hasMore ? parsed.slice(0, safeLimit) : parsed;
  // Read all tips in one local query on the first page of each refresh.
  const tips = safeSkip === 0 && commits.length > 0
    ? await runGit([
        'for-each-ref',
        '--format=%(objectname)%09%(refname)%09%(symref)%09%(upstream)%09%(upstream:track,nobracket)',
        'refs/heads', 'refs/remotes',
      ], normalizedRepo, false)
    : undefined;

  return {
    ok: true,
    commits,
    branches: tips?.ok ? parseGraphBranches(tips.stdout) : undefined,
    hasMore,
    isEmptyRepo: safeSkip === 0 && commits.length === 0,
  };
}

export async function readGitCommitDetails(
  repoPath: string,
  hash: string,
): Promise<GitCommitDetailsResult> {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(hash)) {
    return { ok: false, error: 'Invalid commit hash.' };
  }

  const result = await runGit(
    ['show', '-s', '--format=%B', hash],
    path.normalize(repoPath),
    false,
  );
  if (!result.ok) {
    if (result.code === 'ENOENT') {
      return { ok: false, error: 'Git CLI ("git") was not found in PATH.' };
    }
    return { ok: false, error: result.stderr || 'Failed to read commit details.' };
  }

  return {
    ok: true,
    message: result.stdout.replace(/(?:\r?\n)+$/, ''),
  };
}

export async function readRemoteBranches(repoPath: string): Promise<GitRemoteBranchesResult> {
  const normalizedRepo = path.normalize(repoPath);
  const result = await runGit(
    ['for-each-ref', '--format=%(refname:short)', 'refs/remotes'],
    normalizedRepo,
  );
  if (!result.ok) {
    if (result.code === 'ENOENT') {
      return { ok: false, error: 'Git CLI ("git") was not found in PATH.' };
    }

    return {
      ok: false,
      error: result.stderr || `"${normalizedRepo}" is not a Git repository.`,
    };
  }

  const branches = result.stdout
    .split(/\r?\n/)
    .map((branch) => branch.trim())
    .filter((branch) => branch.length > 0 && !branch.endsWith('/HEAD'));

  return { ok: true, branches };
}

export async function readGitBranches(repoPath: string): Promise<GitBranchesResult> {
  const normalizedRepo = path.normalize(repoPath);
  const result = await runGit(
    [
      'for-each-ref',
      '--format=%(refname:short)%09%(refname)',
      'refs/heads',
      'refs/remotes',
    ],
    normalizedRepo,
  );
  if (!result.ok) {
    if (result.code === 'ENOENT') {
      return { ok: false, error: 'Git CLI ("git") was not found in PATH.' };
    }

    return {
      ok: false,
      error: result.stderr || `"${normalizedRepo}" is not a Git repository.`,
    };
  }

  const branches: { local: string[]; remote: string[] } = {
    local: [],
    remote: [],
  };
  for (const line of result.stdout.split(/\r?\n/)) {
    const [name, fullRef] = line.split('\t');
    if (!name || !fullRef) {
      continue;
    }
    if (fullRef.startsWith('refs/heads/')) {
      branches.local.push(name);
    } else if (fullRef.startsWith('refs/remotes/') && !name.endsWith('/HEAD')) {
      branches.remote.push(name);
    }
  }

  return { ok: true, branches };
}

export async function deleteGitBranch(
  repoPath: string,
  branch: string,
): Promise<GitDeleteBranchResult> {
  const result = await runGit(
    ['branch', '-d', '--', branch],
    path.normalize(repoPath),
  );
  if (!result.ok) {
    if (result.code === 'ENOENT') {
      return { ok: false, error: 'Git CLI ("git") was not found in PATH.' };
    }

    return {
      ok: false,
      error: result.stderr || `Failed to delete local branch "${branch}".`,
    };
  }

  return { ok: true };
}
