import type { RepoState } from '../../shared/ipc';

export type CommandParamDef =
  | {
      name: string;
      kind: 'number';
      defaultValue: number;
      min: number;
      ariaLabel: string;
    }
  | {
      name: string;
      kind: 'force-push-refspec';
    }
  | {
      name: string;
      kind: 'remote-branch';
    };

export interface CommandDefinition {
  id: string;
  label: string;
  template: string;
  params: readonly CommandParamDef[];
  dangerous?: boolean;
  dangerDescription?: string;
}

export const COMMANDS: readonly CommandDefinition[] = [
  {
    id: 'status',
    label: 'Status',
    template: 'git status',
    params: [],
  },
  {
    id: 'branches',
    label: 'Branches',
    template: 'git branch',
    params: [],
  },
  {
    id: 'fetch',
    label: 'Fetch',
    template: 'git fetch',
    params: [],
  },
  {
    id: 'pull',
    label: 'Pull',
    template: 'git pull',
    params: [],
  },
  {
    id: 'push',
    label: 'Push',
    template: 'git push',
    params: [],
  },
  {
    id: 'interactive-rebase',
    label: 'Interactive rebase',
    template: 'git rebase -i HEAD~<N>',
    params: [
      {
        name: 'N',
        kind: 'number',
        defaultValue: 3,
        min: 1,
        ariaLabel: 'Number of commits for interactive rebase',
      },
    ],
  },
  {
    id: 'force-push',
    label: 'Force push',
    template: 'git push origin <refspec>',
    params: [
      {
        name: 'refspec',
        kind: 'force-push-refspec',
      },
    ],
    dangerous: true,
    dangerDescription: 'Warning: overwrites the remote branch history.',
  },
];

export const REMOTE_REBASE_COMMAND: CommandDefinition = {
  id: 'remote-rebase',
  label: 'Rebase onto remote branch',
  template: 'git rebase <branch>',
  params: [
    {
      name: 'branch',
      kind: 'remote-branch',
    },
  ],
};

export const CREATE_BRANCH_COMMAND = 'git branch feature/';

export const CLEAN_MERGED_BRANCHES_COMMAND =
  "git branch --merged main | grep -vE '^\\*|^[[:space:]]*main$' | xargs -r -n 1 git branch -d";

export function buildCheckoutBranchCommand(branch: string, isRemote: boolean): string {
  const checkoutBranch = isRemote ? branch.slice(branch.indexOf('/') + 1) : branch;
  return `git checkout ${quoteShellArgument(checkoutBranch)}`;
}

export interface CommandResolutionContext {
  terminalRunning: boolean;
  repo: RepoState | null;
  numberValues: Readonly<Record<string, number | null>>;
  branchValues?: Readonly<Record<string, string>>;
}

export type CommandResolution =
  | {
      enabled: true;
      text: string;
      tooltip: string;
    }
  | {
      enabled: false;
      reason: string;
      tooltip: string;
    };

export function resolveCommand(
  command: CommandDefinition,
  context: CommandResolutionContext,
): CommandResolution {
  if (!context.terminalRunning) {
    const reason = 'Terminal session is not running.';
    return { enabled: false, reason, tooltip: reason };
  }

  if (!context.repo) {
    const reason = 'Select a Git repository first.';
    return { enabled: false, reason, tooltip: reason };
  }

  let text = command.template;

  for (const param of command.params) {
    const placeholder = `<${param.name}>`;
    if (param.kind === 'number') {
      const value = context.numberValues[param.name];
      if (
        value === null ||
        value === undefined ||
        !Number.isInteger(value) ||
        value < param.min
      ) {
        const reason = `Enter an integer >= ${param.min} for ${param.name}.`;
        return { enabled: false, reason, tooltip: reason };
      }
      text = text.split(placeholder).join(String(value));
    } else if (param.kind === 'force-push-refspec') {
      if (context.repo.isDetachedHead || !context.repo.branch) {
        const reason = 'HEAD is detached; checkout a branch to force push.';
        return { enabled: false, reason, tooltip: reason };
      }
      if (context.repo.isEmptyRepo) {
        const reason = 'Repository has no commits yet.';
        return { enabled: false, reason, tooltip: reason };
      }
      text = text.split(placeholder).join(quoteShellArgument(`+${context.repo.branch}`));
    } else if (param.kind === 'remote-branch') {
      const branch = context.branchValues?.[param.name];
      if (!branch) {
        const reason = `Select a remote branch for ${param.name}.`;
        return { enabled: false, reason, tooltip: reason };
      }
      text = text.split(placeholder).join(quoteShellArgument(branch));
    }
  }

  if (/<[^>]+>/.test(text)) {
    const reason = 'Command contains unresolved parameters.';
    return { enabled: false, reason, tooltip: reason };
  }

  const tooltip = command.dangerDescription
    ? `${text} — ${command.dangerDescription}`
    : text;

  return {
    enabled: true,
    text,
    tooltip,
  };
}

function quoteShellArgument(value: string): string {
  if (/^[A-Za-z0-9._+/-]+$/.test(value)) {
    return value;
  }
  return `'${value.replace(/'/g, "'\\''")}'`;
}
