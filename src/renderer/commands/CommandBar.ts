import type { RepoState } from '../../shared/ipc';
import {
  COMMANDS,
  resolveCommand,
  type CommandDefinition,
} from './commands';

export interface CommandBarOptions {
  isTerminalRunning(): boolean;
  onPickRepo(): void;
  onOpenRecentRepo(repoPath: string): void;
  onRefreshRepo(): void;
  onInsertCommand(text: string): void;
  onRunCommand(text: string): void;
  onStateChangeSubscribe(listener: (running: boolean) => void): () => void;
  onCommandEnteredSubscribe(listener: () => void): () => void;
}

export interface CommandBarInstance {
  element: HTMLElement;
  setRepo(repo: RepoState | null): void;
  setRecentRepos(repositories: RepoState[]): void;
  setRepoError(message: string | null): void;
  destroy(): void;
}

interface CommandBinding {
  command: CommandDefinition;
  button: HTMLButtonElement;
  numberValues: Record<string, number | null>;
}

export function createCommandBar(options: CommandBarOptions): CommandBarInstance {
  const root = document.createElement('div');
  root.className = 'command-bar';

  const repoSection = document.createElement('div');
  repoSection.className = 'command-bar__repo';

  const recentRepos = document.createElement('select');
  recentRepos.className = 'command-bar__recent-repos';
  recentRepos.setAttribute('aria-label', 'Recently opened repositories');
  const recentPlaceholder = document.createElement('option');
  recentPlaceholder.value = '';
  recentPlaceholder.textContent = 'Recent repositories…';
  recentRepos.appendChild(recentPlaceholder);

  const pickRepoButton = document.createElement('button');
  pickRepoButton.type = 'button';
  pickRepoButton.className = 'command-bar__btn command-bar__repo-btn';
  pickRepoButton.textContent = 'Select Repo…';

  const repoStatus = document.createElement('span');
  repoStatus.className = 'command-bar__repo-status';
  repoStatus.textContent = 'No repo selected';

  repoSection.append(recentRepos, pickRepoButton, repoStatus);

  const buttonsRow = document.createElement('div');
  buttonsRow.className = 'command-bar__buttons';

  const errorBanner = document.createElement('div');
  errorBanner.className = 'command-bar__error';
  errorBanner.hidden = true;

  root.append(repoSection, buttonsRow, errorBanner);

  let currentRepo: RepoState | null = null;
  let terminalRunning = options.isTerminalRunning();
  let refreshTimerId: number | null = null;

  const bindings: CommandBinding[] = [];
  const cleanupListeners: Array<() => void> = [];

  for (const command of COMMANDS) {
    const group = document.createElement('div');
    group.className = 'command-bar__item';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = command.dangerous
      ? 'command-bar__btn command-bar__btn--danger'
      : 'command-bar__btn';
    button.textContent = command.label;

    const numberValues: Record<string, number | null> = {};

    const binding: CommandBinding = {
      command,
      button,
      numberValues,
    };
    bindings.push(binding);

    group.appendChild(button);

    for (const param of command.params) {
      if (param.kind !== 'number') {
        continue;
      }

      numberValues[param.name] = param.defaultValue;

      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'command-bar__number-input';
      input.min = String(param.min);
      input.step = '1';
      input.value = String(param.defaultValue);
      input.setAttribute('aria-label', param.ariaLabel);

      const onInput = (): void => {
        const raw = input.value.trim();
        if (raw === '') {
          numberValues[param.name] = null;
        } else {
          const parsed = Number(raw);
          numberValues[param.name] = Number.isInteger(parsed) ? parsed : null;
        }
        updateButtons();
      };

      const onBlur = (): void => {
        const current = numberValues[param.name];
        if (current === null || !Number.isInteger(current) || current < param.min) {
          const fallback = param.defaultValue;
          numberValues[param.name] = fallback;
          input.value = String(fallback);
          updateButtons();
        }
      };

      input.addEventListener('input', onInput);
      input.addEventListener('blur', onBlur);
      cleanupListeners.push(() => {
        input.removeEventListener('input', onInput);
        input.removeEventListener('blur', onBlur);
      });

      group.appendChild(input);
    }

    const onClick = (): void => {
      const resolution = resolveCommand(command, {
        terminalRunning,
        repo: currentRepo,
        numberValues,
      });
      if (!resolution.enabled) {
        return;
      }
      if (command.runOnClick) {
        options.onRunCommand(resolution.text);
      } else {
        options.onInsertCommand(resolution.text);
      }
    };

    button.addEventListener('click', onClick);
    cleanupListeners.push(() => {
      button.removeEventListener('click', onClick);
    });

    buttonsRow.appendChild(group);
  }

  function updateRepoDisplay(): void {
    recentRepos.value = currentRepo?.repoPath ?? '';
    if (!currentRepo) {
      repoStatus.textContent = 'No repo selected';
      repoStatus.removeAttribute('title');
      repoStatus.classList.remove('command-bar__repo-status--detached');
      return;
    }

    let branchLabel: string;
    if (currentRepo.isDetachedHead) {
      branchLabel = 'detached HEAD';
      repoStatus.classList.add('command-bar__repo-status--detached');
    } else if (currentRepo.isEmptyRepo && currentRepo.branch) {
      branchLabel = `${currentRepo.branch} · empty`;
      repoStatus.classList.remove('command-bar__repo-status--detached');
    } else {
      branchLabel = currentRepo.branch ?? 'unknown';
      repoStatus.classList.remove('command-bar__repo-status--detached');
    }

    repoStatus.textContent = `${currentRepo.repoName} (${branchLabel})`;
    repoStatus.title = currentRepo.repoPath;
  }

  function updateButtons(): void {
    for (const binding of bindings) {
      const resolution = resolveCommand(binding.command, {
        terminalRunning,
        repo: currentRepo,
        numberValues: binding.numberValues,
      });
      binding.button.disabled = !resolution.enabled;
      binding.button.title = resolution.tooltip;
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

  const onPickRepo = (): void => {
    options.onPickRepo();
  };

  const onRecentRepoChange = (): void => {
    const repoPath = recentRepos.value;
    if (repoPath) {
      options.onOpenRecentRepo(repoPath);
    }
  };

  pickRepoButton.addEventListener('click', onPickRepo);
  recentRepos.addEventListener('change', onRecentRepoChange);
  cleanupListeners.push(() => {
    pickRepoButton.removeEventListener('click', onPickRepo);
    recentRepos.removeEventListener('change', onRecentRepoChange);
  });

  const unsubRunning = options.onStateChangeSubscribe((running) => {
    terminalRunning = running;
    updateButtons();
  });
  cleanupListeners.push(unsubRunning);

  const unsubEnter = options.onCommandEnteredSubscribe(() => {
    if (!currentRepo) {
      return;
    }
    if (refreshTimerId !== null) {
      window.clearTimeout(refreshTimerId);
    }
    refreshTimerId = window.setTimeout(() => {
      refreshTimerId = null;
      options.onRefreshRepo();
    }, 300);
  });
  cleanupListeners.push(unsubEnter);

  const onWindowFocus = (): void => {
    if (currentRepo) {
      options.onRefreshRepo();
    }
  };
  window.addEventListener('focus', onWindowFocus);
  cleanupListeners.push(() => {
    window.removeEventListener('focus', onWindowFocus);
  });

  updateRepoDisplay();
  updateButtons();

  return {
    element: root,
    setRepo(repo: RepoState | null): void {
      currentRepo = repo;
      showRepoError(null);
      updateRepoDisplay();
      updateButtons();
    },
    setRecentRepos(repositories: RepoState[]): void {
      recentRepos.replaceChildren(recentPlaceholder);
      for (const repo of repositories) {
        const option = document.createElement('option');
        option.value = repo.repoPath;
        const branch = repo.isDetachedHead ? 'detached HEAD' : repo.branch ?? 'unknown';
        option.textContent = `${repo.repoName} (${branch})`;
        option.title = repo.repoPath;
        recentRepos.appendChild(option);
      }
      updateRepoDisplay();
    },
    setRepoError(message: string | null): void {
      showRepoError(message);
    },
    destroy(): void {
      if (refreshTimerId !== null) {
        window.clearTimeout(refreshTimerId);
      }
      for (const cleanup of cleanupListeners) {
        cleanup();
      }
      root.remove();
    },
  };
}
