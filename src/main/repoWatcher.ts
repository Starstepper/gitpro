import fs from 'fs';
import path from 'path';

const DEBOUNCE_MS = 200;

export interface RepositoryWatcher {
  close(): void;
}

function isMissingPath(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

async function resolveGitDirectories(repoPath: string): Promise<{
  gitDir: string;
  commonDir: string;
}> {
  const markerPath = path.join(repoPath, '.git');
  const markerStat = await fs.promises.stat(markerPath);
  let gitDir = markerPath;

  if (!markerStat.isDirectory()) {
    const marker = await fs.promises.readFile(markerPath, 'utf8');
    const match = marker.match(/^gitdir:\s*(.+)\s*$/im);
    if (!match) {
      throw new Error(`Invalid Git directory pointer in "${markerPath}".`);
    }
    gitDir = path.resolve(repoPath, match[1]);
  }

  let commonDir = gitDir;
  try {
    const commonDirPointer = await fs.promises.readFile(path.join(gitDir, 'commondir'), 'utf8');
    commonDir = path.resolve(gitDir, commonDirPointer.trim());
  } catch (error) {
    if (!isMissingPath(error)) {
      throw error;
    }
  }

  return { gitDir, commonDir };
}

export async function watchRepository(
  repoPath: string,
  onChange: () => void,
  onError: (error: Error) => void,
): Promise<RepositoryWatcher> {
  const { gitDir, commonDir } = await resolveGitDirectories(repoPath);
  const watchers: fs.FSWatcher[] = [];
  let refsWatcher: fs.FSWatcher | null = null;
  let debounceTimer: NodeJS.Timeout | null = null;
  let closed = false;

  const scheduleChange = (): void => {
    if (closed) {
      return;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!closed) {
        onChange();
      }
    }, DEBOUNCE_MS);
  };

  const attachWatcher = (
    directory: string,
    recursive: boolean,
    shouldNotify: (filename: string | null) => boolean,
  ): fs.FSWatcher => {
    const watcher = fs.watch(directory, { recursive }, (_eventType, filename) => {
      const name = filename === null ? null : filename.toString();
      if (shouldNotify(name)) {
        scheduleChange();
      }
      if (directory === commonDir && name === 'refs') {
        attachRefsWatcher();
      }
    });
    watcher.on('error', onError);
    watchers.push(watcher);
    return watcher;
  };

  const attachRefsWatcher = (): void => {
    if (refsWatcher || closed) {
      return;
    }
    const refsPath = path.join(commonDir, 'refs');
    try {
      refsWatcher = attachWatcher(refsPath, true, () => true);
    } catch (error) {
      if (!isMissingPath(error)) {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  };

  const shouldWatchGitDir = (filename: string | null): boolean =>
    filename === null ||
    filename === 'HEAD' ||
    filename === 'index' ||
    filename === 'packed-refs' ||
    filename === 'refs';
  const shouldWatchCommonDir = (filename: string | null): boolean =>
    filename === null ||
    filename === 'packed-refs' ||
    (commonDir !== gitDir && filename === 'refs');

  attachWatcher(gitDir, false, shouldWatchGitDir);
  if (commonDir !== gitDir) {
    attachWatcher(commonDir, false, shouldWatchCommonDir);
  }
  attachRefsWatcher();

  return {
    close(): void {
      closed = true;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      for (const watcher of watchers) {
        watcher.close();
      }
      refsWatcher = null;
    },
  };
}
