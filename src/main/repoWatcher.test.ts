import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { watchRepository, type RepositoryWatcher } from './repoWatcher';

describe('watchRepository', () => {
  let temporaryDirectory: string | null = null;
  let watcher: RepositoryWatcher | null = null;

  afterEach(async () => {
    watcher?.close();
    watcher = null;
    if (temporaryDirectory) {
      await fs.promises.rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = null;
    }
  });

  it('debounces HEAD, index, packed refs, and nested ref updates', async () => {
    temporaryDirectory = await fs.promises.mkdtemp(
      path.join(os.tmpdir(), 'git-graph-terminal-watch-'),
    );
    const gitDir = path.join(temporaryDirectory, '.git');
    const refsDir = path.join(gitDir, 'refs', 'heads');
    await fs.promises.mkdir(refsDir, { recursive: true });
    await fs.promises.writeFile(path.join(gitDir, 'HEAD'), 'ref: refs/heads/main\n');
    await fs.promises.writeFile(path.join(gitDir, 'index'), '');

    let changeCount = 0;
    let resolveChange: (() => void) | null = null;
    const changed = new Promise<void>((resolve) => {
      resolveChange = resolve;
    });
    watcher = await watchRepository(
      temporaryDirectory,
      () => {
        changeCount += 1;
        resolveChange?.();
        resolveChange = null;
      },
      (error) => {
        throw error;
      },
    );

    await fs.promises.writeFile(path.join(gitDir, 'HEAD'), 'ref: refs/heads/feature\n');
    await fs.promises.writeFile(path.join(gitDir, 'index'), 'updated');
    await fs.promises.writeFile(path.join(gitDir, 'packed-refs'), '');
    await fs.promises.writeFile(path.join(refsDir, 'feature'), 'commit-hash\n');

    await changed;
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect(changeCount).toBe(1);
  });
});
