import { describe, expect, it } from 'vitest';
import {
  buildCheckoutBranchCommand,
  REMOTE_REBASE_COMMAND,
  resolveCommand,
} from './commands';

const repo = {
  repoPath: 'C:\\Repos\\project',
  repoName: 'project',
  branch: 'main',
  isDetachedHead: false,
  isEmptyRepo: false,
};

function resolveRemoteRebase(branch: string) {
  return resolveCommand(REMOTE_REBASE_COMMAND, {
    terminalRunning: true,
    repo,
    numberValues: {},
    branchValues: { branch },
  });
}

describe('remote rebase command', () => {
  it('builds the selected remote branch command', () => {
    expect(resolveRemoteRebase('origin/main')).toMatchObject({
      enabled: true,
      text: 'git rebase origin/main',
    });
  });

  describe('checkout branch command', () => {
    it('checks out a local branch', () => {
      expect(buildCheckoutBranchCommand('feature/ui', false)).toBe(
        'git checkout feature/ui',
      );
    });

    it('checks out the local name for a remote branch', () => {
      expect(buildCheckoutBranchCommand('origin/main', true)).toBe(
        'git checkout main',
      );
    });

    it('quotes shell-special branch names', () => {
      expect(buildCheckoutBranchCommand('origin/topic;echo', true)).toBe(
        "git checkout 'topic;echo'",
      );
    });
  });

  it('quotes shell-special branch names before inserting the command', () => {
    expect(resolveRemoteRebase('origin/topic;echo')).toMatchObject({
      enabled: true,
      text: "git rebase 'origin/topic;echo'",
    });
  });
});
