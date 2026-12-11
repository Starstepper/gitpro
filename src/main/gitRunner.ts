import { execFile } from 'child_process';
import path from 'path';
import type { RepoState } from '../shared/ipc';

interface ExecGitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | string | null;
}

function runGit(args: readonly string[], cwd: string): Promise<ExecGitResult> {
  return new Promise((resolve) => {
    execFile(
      'git',
      [...args],
      { cwd, windowsHide: true },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({
            ok: true,
            stdout: stdout.trim(),
            stderr: stderr.trim(),
            code: 0,
          });
          return;
        }

        const errWithCode = error as NodeJS.ErrnoException;
        resolve({
          ok: false,
          stdout: stdout.trim(),
          stderr: stderr.trim() || error.message,
          code: errWithCode.code ?? null,
        });
      },
    );
  });
}

export type InspectRepoResult =
  | { ok: true; repo: RepoState }
  | { ok: false; error: string };

export async function inspectGitRepository(folderPath: string): Promise<InspectRepoResult> {
  const normalizedFolder = path.normalize(folderPath);
  const topLevel = await runGit(['rev-parse', '--show-toplevel'], normalizedFolder);

  if (!topLevel.ok) {
    if (topLevel.code === 'ENOENT') {
      return {
        ok: false,
        error: 'Git CLI ("git") was not found in PATH. Install Git for Windows and try again.',
      };
    }

    return {
      ok: false,
      error: `"${normalizedFolder}" is not inside a Git repository.`,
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
