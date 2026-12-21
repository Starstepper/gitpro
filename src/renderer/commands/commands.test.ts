import { describe, expect, it } from 'vitest';
import {
  buildCheckoutBranchCommand,
  CLEAN_MERGED_BRANCHES_COMMAND,
  COMMANDS,
  CREATE_BRANCH_COMMAND,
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

function resolveButton(id: string, currentRepo: typeof repo = repo) {
  const command = COMMANDS.find((item) => item.id === id);
  if (!command) {
    throw new Error(`Missing command: ${id}`);
  }
  return resolveCommand(command, {
    terminalRunning: true,
    repo: currentRepo,
    numberValues: {},
  });
}

describe('command suggestions', () => {
  it('starts a new branch name without renaming the current branch', () => {
    expect(CREATE_BRANCH_COMMAND).toBe('git branch feature/');
  });

  it('offers status and fetch as insert-only commands', () => {
    for (const id of ['status', 'fetch']) {
      expect(resolveButton(id)).toEqual({
        enabled: true,
        text: `git ${id}`,
        tooltip: `git ${id}`,
      });
    }
    for (const command of COMMANDS) {
      expect(command).not.toHaveProperty('runOnClick');
    }
  });
});

describe('force push', () => {
  it.each([
    ['feature/ui', 'git push origin +feature/ui'],
    ["feature/it's", "git push origin '+feature/it'\\''s'"],
    ['feature/$topic', "git push origin '+feature/$topic'"],
  ])('quotes the complete refspec when needed for %s', (branch, text) => {
    expect(resolveButton('force-push', { ...repo, branch })).toEqual({
      enabled: true,
      text,
      tooltip: `${text} — Warning: overwrites the remote branch history.`,
    });
    expect(COMMANDS.find((item) => item.id === 'force-push')?.dangerous).toBe(true);
  });

  it('is disabled for detached HEAD and empty repositories', () => {
    expect(resolveButton('force-push', { ...repo, isDetachedHead: true }))
      .toMatchObject({ enabled: false, tooltip: expect.stringContaining('detached') });
    expect(resolveButton('force-push', { ...repo, isEmptyRepo: true }))
      .toMatchObject({ enabled: false, tooltip: expect.stringContaining('no commits') });
  });
});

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

  describe('merged branch cleanup command', () => {
    it('deletes merged local branches other than main and the current branch', () => {
      expect(CLEAN_MERGED_BRANCHES_COMMAND).toBe(
        "git branch --merged main | grep -vE '^\\*|^[[:space:]]*main$' | xargs -r -n 1 git branch -d",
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
