import { execFile } from 'child_process';
import os from 'os';
import path from 'path';
import { expect, it, vi } from 'vitest';
import { inspectGitRepository } from './gitRunner';

vi.mock('child_process', () => ({
  execFile: vi.fn((_file, _args, _options, callback) => {
    callback(Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }), '', '');
  }),
}));

it('distinguishes a missing working directory from a missing git executable', async () => {
  const absent = path.join(os.tmpdir(), 'git-pro-absent-' + process.pid + '-' + Date.now());
  expect(await inspectGitRepository(absent)).toMatchObject({ ok: false, reason: 'missing-directory' });
  expect(await inspectGitRepository(os.tmpdir())).toMatchObject({ ok: false, reason: 'git-not-found' });
  expect(execFile).toHaveBeenCalledTimes(2);
});
