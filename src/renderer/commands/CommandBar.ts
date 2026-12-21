import type { GitBranches, RepoState } from '../../shared/ipc';
import { createAboutDialog } from './AboutDialog';
import { createRepositoryMenu } from './RepositoryMenu';
import { createBranchMenu } from './BranchMenu';
import { createRebaseDialog } from './RebaseDialog';
import { COMMANDS, resolveCommand, type CommandDefinition } from './commands';

export interface CommandBarOptions {
  isTerminalRunning(): boolean;
  onPickRepo(): void;
  onOpenRecentRepo(repoPath: string): void;
  onInsertCommand(text: string): void;
  onGetRemoteBranches(repoPath: string): Promise<string[]>;
  onGetBranches(repoPath: string): Promise<GitBranches>;
  onDeleteBranch(repoPath: string, branch: string): Promise<void>;
  onStateChangeSubscribe(listener: (running: boolean) => void): () => void;
}

export interface CommandBarInstance {
  element: HTMLElement;
  showAbout(): void;
  setRepo(repo: RepoState | null): void;
  setRecentRepos(repositories: RepoState[]): void;
  setRepoError(message: string | null): void;
  destroy(): void;
}

export interface CommandBinding {
  command: CommandDefinition;
  button: HTMLButtonElement;
  numberValues: Record<string, number | null>;
}

export interface CommandState {
  readonly currentRepo: RepoState | null;
  readonly terminalRunning: boolean;
  readonly repoGeneration: number;
}

interface Dropdown {
  button: HTMLButtonElement;
  menu: HTMLDivElement;
  close(): void;
  destroy(): void;
}

export function createCommandBar(options: CommandBarOptions): CommandBarInstance {
  const root = document.createElement('div');
  root.className = 'command-bar';

  const buttonsRow = document.createElement('div');
  buttonsRow.className = 'command-bar__buttons';

  const errorBanner = document.createElement('div');
  errorBanner.className = 'command-bar__error';
  errorBanner.hidden = true;

  let currentRepo: RepoState | null = null;
  let terminalRunning = options.isTerminalRunning();
  let repoGeneration = 0;
  const bindings: CommandBinding[] = [];
  const cleanupListeners: Array<() => void> = [];
  const state: CommandState = {
    get currentRepo() { return currentRepo; },
    get terminalRunning() { return terminalRunning; },
    get repoGeneration() { return repoGeneration; },
  };
  const about = createAboutDialog();
  const repositories = createRepositoryMenu(options, closeOtherDropdowns);
  const rebase = createRebaseDialog(options, state, showRepoError, updateButtons);
  const dropdownMenus: Dropdown[] = [repositories];

  root.append(
    repositories.element,
    buttonsRow,
    errorBanner,
    rebase.parameterDialog,
    rebase.remoteBranchDialog,
    about.element,
  );

  for (const command of COMMANDS) {
    const group = document.createElement('div');
    group.className = 'command-bar__item';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = command.dangerous
      ? 'command-bar__btn command-bar__btn--danger'
      : 'command-bar__btn';
    const isRebaseDropdown = command.id === 'interactive-rebase';
    const isBranchesDropdown = command.id === 'branches';
    const hasDropdown = isRebaseDropdown || isBranchesDropdown;
    button.textContent = hasDropdown
      ? `${isBranchesDropdown ? 'Branches' : 'Rebase'} ▾`
      : command.label;

    const numberValues: Record<string, number | null> = {};
    for (const param of command.params) {
      if (param.kind === 'number') {
        numberValues[param.name] = param.defaultValue;
      }
    }

    const binding: CommandBinding = {
      command,
      button,
      numberValues,
    };
    bindings.push(binding);

    group.appendChild(button);
    const dropdown = isRebaseDropdown
      ? rebase.createMenu(binding)
      : isBranchesDropdown
        ? createBranchMenu(button, options, state, showRepoError)
        : null;
    if (dropdown) {
      dropdownMenus.push(dropdown);
      group.classList.add('command-bar__item--dropdown');
      group.appendChild(dropdown.menu);
    }

    const onClick = (): void => {
      if (dropdown) {
        closeOtherDropdowns(dropdown.menu);
        if (dropdown.menu.hidden) {
          dropdown.open();
        } else {
          dropdown.close();
        }
        return;
      }
      if (command.params.some((param) => param.kind === 'number')) {
        rebase.openParameterDialog(binding);
        return;
      }
      dispatchCommand(binding, numberValues);
    };

    button.addEventListener('click', onClick);
    cleanupListeners.push(() => {
      button.removeEventListener('click', onClick);
    });

    buttonsRow.appendChild(group);
  }

  function closeOtherDropdowns(activeMenu?: HTMLElement): void {
    for (const dropdown of dropdownMenus) {
      if (dropdown.menu !== activeMenu) {
        dropdown.close();
      }
    }
  }

  function dispatchCommand(
    binding: CommandBinding,
    numberValues: Readonly<Record<string, number | null>>,
  ): void {
    const resolution = resolveCommand(binding.command, {
      terminalRunning,
      repo: currentRepo,
      numberValues,
    });
    if (!resolution.enabled) {
      return;
    }
    options.onInsertCommand(resolution.text);
  }

  function updateButtons(): void {
    if (!terminalRunning || !currentRepo) {
      closeOtherDropdowns();
    }
    for (const binding of bindings) {
      const resolution = resolveCommand(binding.command, {
        terminalRunning,
        repo: currentRepo,
        numberValues: binding.numberValues,
      });
      const loading = binding.command.id === 'interactive-rebase' && rebase.loading;
      binding.button.disabled = !resolution.enabled || loading;
      binding.button.title =
        binding.command.id === 'interactive-rebase'
          ? loading
            ? 'Loading remote branches…'
            : 'Choose interactive or remote rebase'
          : binding.command.id === 'branches'
            ? 'Show local and remote branches'
            : resolution.tooltip;
    }
  }

  function showRepoError(message: string | null): void {
    if (!message) {
      errorBanner.hidden = true;
      errorBanner.textContent = '';
      return;
    }
    errorBanner.hidden = false;
    errorBanner.textContent = message;
  }

  const onDocumentClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Node)) {
      return;
    }
    for (const menuInstance of dropdownMenus) {
      if (
        !menuInstance.button.contains(event.target) &&
        !menuInstance.menu.contains(event.target)
      ) {
        menuInstance.close();
      }
    }
  };

  document.addEventListener('click', onDocumentClick);
  cleanupListeners.push(() => document.removeEventListener('click', onDocumentClick));

  const unsubRunning = options.onStateChangeSubscribe((running) => {
    terminalRunning = running;
    updateButtons();
  });
  cleanupListeners.push(unsubRunning);

  repositories.setRepo(currentRepo);
  updateButtons();

  return {
    element: root,
    showAbout: about.showAbout,
    setRepo(repo: RepoState | null): void {
      const repoContextChanged =
        currentRepo?.repoPath.toLowerCase() !== repo?.repoPath.toLowerCase() ||
        currentRepo?.branch !== repo?.branch;
      currentRepo = repo;
      if (repoContextChanged) {
        repoGeneration += 1;
        closeOtherDropdowns();
        rebase.reset();
      }
      showRepoError(null);
      repositories.setRepo(currentRepo);
      updateButtons();
    },
    setRecentRepos: repositories.setRecentRepos,
    setRepoError: showRepoError,
    destroy(): void {
      repoGeneration += 1;
      for (const dropdown of dropdownMenus) {
        dropdown.destroy();
      }
      about.destroy();
      rebase.destroy();
      for (const cleanup of cleanupListeners) {
        cleanup();
      }
      root.remove();
    },
  };
}
