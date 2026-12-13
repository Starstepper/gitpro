import './styles.css';
import type { RepoState } from '../shared/ipc';
import { createCommandBar } from './commands/CommandBar';
import { createGraphPane } from './graph/GraphPane';
import { createSplitPane, type SplitPaneInstance } from './layout/SplitPane';
import { createTerminalWorkspace } from './terminal/TerminalWorkspace';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Root element #app not found');
}

let currentRepo: RepoState | null = null;

const welcomeScreen = document.createElement('main');
welcomeScreen.className = 'repo-welcome';

const welcomeCard = document.createElement('div');
welcomeCard.className = 'repo-welcome__card';

const welcomeTitle = document.createElement('h1');
welcomeTitle.className = 'repo-welcome__title';
welcomeTitle.textContent = 'Git Pro';

const welcomeSubtitle = document.createElement('p');
welcomeSubtitle.className = 'repo-welcome__subtitle';
welcomeSubtitle.textContent =
  'Select a Git repository to view its commit graph and open an interactive Git Bash terminal.';

const welcomePickButton = document.createElement('button');
welcomePickButton.type = 'button';
welcomePickButton.className = 'repo-welcome__btn';
welcomePickButton.textContent = 'Select Repo…';

const welcomeError = document.createElement('p');
welcomeError.className = 'repo-welcome__error';
welcomeError.hidden = true;

welcomeCard.append(welcomeTitle, welcomeSubtitle, welcomePickButton, welcomeError);
welcomeScreen.appendChild(welcomeCard);

const workspace = document.createElement('div');
workspace.className = 'workspace';
workspace.hidden = true;

app.append(welcomeScreen, workspace);
welcomeScreen.hidden = true;

const graphPane = createGraphPane();
let graphSplitPane: SplitPaneInstance | null = null;
const terminalWorkspace = createTerminalWorkspace({
  onWorkingDirectoryChange: (cwd) => {
    void syncRepoToTerminalCwd(cwd);
  },
  onGraphVisibilityChange: (visible) => {
    graphSplitPane?.setLeftVisible(visible);
    window.electronAPI.app.reportGraphVisibility(visible);
  },
});
terminalWorkspace.setTheme(graphPane.getTheme());
graphPane.onThemeChange((theme) => terminalWorkspace.setTheme(theme));

const commandBar = createCommandBar({
  isTerminalRunning: () => terminalWorkspace.isRunning(),
  onPickRepo: () => {
    void pickRepository();
  },
  onOpenRecentRepo: (repoPath) => {
    void openRecentRepository(repoPath);
  },
  onRefreshRepo: () => {
    void refreshRepository();
  },
  onInsertCommand: (text) => {
    terminalWorkspace.insertText(text);
  },
  onRunCommand: (text) => {
    terminalWorkspace.runCommand(text);
  },
  onGetBranches: async (repoPath) => {
    const result = await window.electronAPI.git.getBranches(repoPath);
    if (!result.ok) {
      throw new Error(result.error);
    }
    return result.branches;
  },
  onDeleteBranch: async (repoPath, branch) => {
    const result = await window.electronAPI.git.deleteBranch(repoPath, branch);
    if (!result.ok) {
      throw new Error(result.error);
    }
  },
  onFetchRemoteBranches: async () => {
    const repoPath = currentRepo?.repoPath;
    if (!repoPath) {
      throw new Error('Select a Git repository first.');
    }
    await terminalWorkspace.runCommandAndWait('git fetch');
    const result = await window.electronAPI.git.getRemoteBranches(repoPath);
    if (!result.ok) {
      throw new Error(result.error);
    }
    return result.branches;
  },
  onStateChangeSubscribe: (listener) => terminalWorkspace.onStateChange(listener),
  onCommandEnteredSubscribe: (listener) =>
    terminalWorkspace.onCommandEntered(listener),
});
window.electronAPI.app.onShowAbout(() => commandBar.showAbout());
const removeSplitTerminalListener = window.electronAPI.app.onSplitTerminal((direction) => {
  terminalWorkspace.split(direction);
});

function activateRepository(repo: RepoState): void {
  welcomeError.hidden = true;
  currentRepo = repo;
  welcomeScreen.hidden = true;
  workspace.hidden = false;

  commandBar.setRepo(currentRepo);
  graphPane.setRepo(currentRepo);
  void terminalWorkspace.setWorkingDirectory(currentRepo.repoPath);
}

async function refreshRecentRepositories(): Promise<void> {
  const result = await window.electronAPI.repo.getRecent();
  if (!result.ok) {
    if (currentRepo) {
      commandBar.setRepoError(result.error);
    } else {
      welcomeError.hidden = false;
      welcomeError.textContent = result.error;
    }
    return;
  }
  commandBar.setRepoError(null);
  commandBar.setRecentRepos(result.repositories);
}

async function pickRepository(): Promise<void> {
  const result = await window.electronAPI.repo.pick();
  if (!result.ok) {
    if (currentRepo === null) {
      welcomeError.hidden = false;
      welcomeError.textContent = result.error;
    } else {
      commandBar.setRepoError(result.error);
    }
    return;
  }
  if (result.canceled) {
    return;
  }

  activateRepository(result.repo);
  void refreshRecentRepositories();
}

async function openRecentRepository(repoPath: string): Promise<void> {
  const result = await window.electronAPI.repo.openRecent(repoPath);
  if (!result.ok) {
    commandBar.setRepoError(result.error);
    void refreshRecentRepositories();
    return;
  }
  if (result.canceled) {
    return;
  }
  activateRepository(result.repo);
  void refreshRecentRepositories();
}

async function refreshRepository(): Promise<void> {
  if (!currentRepo) {
    return;
  }
  const result = await window.electronAPI.repo.getState();
  if (!result.ok) {
    commandBar.setRepoError(result.error);
    return;
  }
  const prevBranch = currentRepo.branch;
  const prevDetached = currentRepo.isDetachedHead;
  const prevPath = currentRepo.repoPath;
  currentRepo = result.repo;
  commandBar.setRepo(currentRepo);

  if (
    currentRepo &&
    (currentRepo.repoPath !== prevPath ||
      currentRepo.branch !== prevBranch ||
      currentRepo.isDetachedHead !== prevDetached)
  ) {
    graphPane.setRepo(currentRepo);
  } else if (!currentRepo) {
    graphPane.setRepo(null);
  } else {
    graphPane.refresh();
  }
}

let terminalCwdGeneration = 0;

async function syncRepoToTerminalCwd(cwd: string): Promise<void> {
  const generation = ++terminalCwdGeneration;
  const result = await window.electronAPI.repo.setTerminalCwd(cwd);
  if (generation !== terminalCwdGeneration) {
    return;
  }
  if (!result.ok) {
    commandBar.setRepoError(result.error);
    return;
  }

  const previousRepo = currentRepo;
  currentRepo = result.repo;
  commandBar.setRepo(currentRepo);
  void refreshRecentRepositories();

  if (!currentRepo) {
    graphPane.setRepo(null);
    return;
  }

  if (
    !previousRepo ||
    currentRepo.repoPath.toLowerCase() !== previousRepo.repoPath.toLowerCase() ||
    currentRepo.branch !== previousRepo.branch ||
    currentRepo.isDetachedHead !== previousRepo.isDetachedHead
  ) {
    graphPane.setRepo(currentRepo);
  } else {
    graphPane.refresh();
  }
}

window.electronAPI.repo.onChanged(() => {
  void refreshRepository();
});

welcomePickButton.addEventListener('click', () => {
  void pickRepository();
});

const rightPane = document.createElement('div');
rightPane.className = 'right-pane';
rightPane.append(commandBar.element, terminalWorkspace.element);

graphSplitPane = createSplitPane({
  container: workspace,
  left: graphPane.element,
  right: rightPane,
  initialRatio: 0.5,
  minLeftWidth: 280,
  minRightWidth: 280,
  ariaLabel: 'Resize Graph and Terminal panes',
});

const removeGraphToggleListener = window.electronAPI.app.onToggleGraph(() => {
  terminalWorkspace.toggleGraph();
});
window.electronAPI.app.reportGraphVisibility(true);

window.addEventListener('beforeunload', () => {
  removeSplitTerminalListener();
  removeGraphToggleListener();
  terminalWorkspace.destroy();
});

async function initializeRepository(): Promise<void> {
  await refreshRecentRepositories();
  const result = await window.electronAPI.repo.getState();
  if (!result.ok) {
    welcomeError.hidden = false;
    welcomeError.textContent = result.error;
    welcomeScreen.hidden = false;
    return;
  }

  if (result.repo) {
    activateRepository(result.repo);
    return;
  }

  welcomeScreen.hidden = false;
}

void initializeRepository();
