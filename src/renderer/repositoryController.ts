import type { ElectronAPI, RepoGetStateResult, RepoPickResult, RepoState } from '../shared/ipc';
import type { CommandBarInstance } from './commands/CommandBar';
import type { GraphPaneInstance } from './graph/GraphPane';
import type { TerminalWorkspaceInstance } from './terminal/TerminalWorkspace';

interface ControllerOptions {
  api: ElectronAPI['repo'];
  commands: Pick<CommandBarInstance, 'setRepo' | 'setRepoError' | 'setRecentRepos'>;
  graph: Pick<GraphPaneInstance, 'setRepo' | 'refresh'>;
  terminal: Pick<TerminalWorkspaceInstance, 'setWorkingDirectory' | 'onCommandEntered'>;
  focusTarget: EventTarget;
  showWelcome(error: string | null): void;
  showWorkspace(): void;
}

export function createRepositoryController(options: ControllerOptions) {
  const { api, commands, graph, terminal, focusTarget } = options;
  let current: RepoState | null = null;
  let pendingCwd: string | null = null;
  let workspaceVisible = false;
  let generation = 0;
  let busy = false;
  let refreshPending = false;
  let enterTimer: ReturnType<typeof setTimeout> | undefined;

  function reportError(message: string): void {
    if (workspaceVisible) {
      commands.setRepoError(message);
    } else {
      options.showWelcome(message);
    }
  }

  function display(repo: RepoState | null): void {
    const previous = current;
    current = repo;
    commands.setRepo(repo);
    if (
      repo && previous &&
      repo.repoPath.toLowerCase() === previous.repoPath.toLowerCase() &&
      repo.branch === previous.branch &&
      repo.isDetachedHead === previous.isDetachedHead &&
      repo.isEmptyRepo === previous.isEmptyRepo
    ) {
      graph.refresh();
    } else {
      graph.setRepo(repo);
    }
  }

  async function loadRecent(id: number): Promise<string | null> {
    const result = await api.getRecent().catch(ipcError);
    if (id !== generation) {
      return null;
    }
    if (result.ok) {
      commands.setRecentRepos(result.repositories);
      return null;
    }
    if (workspaceVisible) {
      reportError(result.error);
    }
    return result.error;
  }

  function ipcError(error: unknown): { ok: false; error: string } {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }

  function finish(id: number): void {
    // An obsolete request must never release the next selection's pending refresh.
    if (id !== generation) {
      return;
    }
    busy = false;
    if (refreshPending) {
      refreshPending = false;
      void refresh();
    }
  }

  async function refresh(): Promise<void> {
    if (busy) {
      refreshPending = true;
      return;
    }
    if (!current) {
      return;
    }
    busy = true;
    const id = generation;
    try {
      const result = await api.getState().catch(ipcError);
      if (id !== generation) {
        return;
      }
      if (result.ok) {
        display(result.repo);
      } else {
        reportError(result.error);
      }
    } finally {
      finish(id);
    }
  }

  function activate(repo: RepoState): void {
    workspaceVisible = true;
    options.showWorkspace();
    display(repo);
    void terminal.setWorkingDirectory(repo.repoPath);
  }

  async function initialize(): Promise<void> {
    const id = ++generation;
    busy = true;
    const error = await loadRecent(id);
    if (id !== generation) {
      return;
    }
    const result = await api.getState().catch(ipcError);
    if (id !== generation) {
      return;
    }
    if (result.ok && result.repo) {
      activate(result.repo);
    } else {
      options.showWelcome(result.ok ? error : result.error);
    }
    finish(id);
  }

  async function select(
    source: 'picker' | 'recent' | 'terminal',
    read: () => Promise<RepoGetStateResult | RepoPickResult>,
  ): Promise<void> {
    const id = ++generation;
    clearTimeout(enterTimer);
    busy = true;
    refreshPending = false;
    try {
      const result = await read().catch(ipcError);
      if (id !== generation) {
        return;
      }
      if (!result.ok || ('canceled' in result && result.canceled)) {
        if (source === 'terminal') {
          pendingCwd = null;
          display(null);
        } else if (pendingCwd) {
          // A canceled picker may have superseded an unfinished terminal switch.
          return syncTerminal(pendingCwd);
        }
        if (!result.ok) {
          reportError(result.error);
          if (source === 'recent') {
            void loadRecent(id);
          }
        }
        return;
      }
      pendingCwd = null;
      if (result.repo && source !== 'terminal') {
        activate(result.repo);
      } else {
        display(result.repo);
      }
      void loadRecent(id);
    } finally {
      finish(id);
    }
  }

  function syncTerminal(cwd: string): Promise<void> {
    pendingCwd = cwd;
    // The active shell has already changed. Do not offer the previous branch.
    commands.setRepo(null);
    return select('terminal', () => api.setTerminalCwd(cwd));
  }

  const unsubscribeChange = api.onChanged(refresh);
  const unsubscribeEnter = terminal.onCommandEntered(() => {
    if (current) {
      clearTimeout(enterTimer);
      enterTimer = setTimeout(refresh, 300);
    }
  });
  const onFocus = (): void => {
    if (current && !busy) {
      void refresh();
    }
  };
  focusTarget.addEventListener('focus', onFocus);

  return {
    initialize,
    pick: () => select('picker', () => api.pick()),
    openRecent: (path: string) => select('recent', () => api.openRecent(path)),
    syncTerminal,
    destroy(): void {
      ++generation;
      clearTimeout(enterTimer);
      unsubscribeChange();
      unsubscribeEnter();
      focusTarget.removeEventListener('focus', onFocus);
    },
  };
}
