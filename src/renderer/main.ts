import './styles.css';
import './layout/layout.css';
import './graph/graph.css';
import './layout/rightPane.css';
import './terminal/workspace.css';
import './commands/commands.css';
import './terminal/terminal.css';
import { createRepositoryController } from './repositoryController';
import { createCommandBar } from './commands/CommandBar';
import { createGraphPane } from './graph/GraphPane';
import { createSplitPane, type SplitPaneInstance } from './layout/SplitPane';
import { createTerminalWorkspace } from './terminal/TerminalWorkspace';

const app = document.getElementById('app');
if (!app) {
  throw new Error('Root element #app not found');
}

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
    void repositories.syncTerminal(cwd);
  },
  onGraphVisibilityChange: (visible) => {
    graphSplitPane?.setLeftVisible(visible);
    window.electronAPI.app.reportGraphVisibility(visible);
  },
});
terminalWorkspace.setTheme(graphPane.getTheme());
const removeThemeListener = graphPane.onThemeChange((theme) => terminalWorkspace.setTheme(theme));

const commandBar = createCommandBar({
  isTerminalRunning: () => terminalWorkspace.isRunning(),
  onPickRepo: () => {
    void repositories.pick();
  },
  onOpenRecentRepo: (repoPath) => {
    void repositories.openRecent(repoPath);
  },
  onInsertCommand: (text) => {
    terminalWorkspace.insertText(text);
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
  onGetRemoteBranches: async (repoPath) => {
    const result = await window.electronAPI.git.getRemoteBranches(repoPath);
    if (!result.ok) {
      throw new Error(result.error);
    }
    return result.branches;
  },
  onStateChangeSubscribe: (listener) => terminalWorkspace.onStateChange(listener),
});

const repositories = createRepositoryController({
  api: window.electronAPI.repo,
  commands: commandBar,
  graph: graphPane,
  terminal: terminalWorkspace,
  focusTarget: window,
  showWelcome(error) {
    welcomeScreen.hidden = false;
    welcomeError.hidden = !error;
    welcomeError.textContent = error ?? '';
  },
  showWorkspace() {
    welcomeScreen.hidden = true;
    workspace.hidden = false;
  },
});

const removeAboutListener = window.electronAPI.app.onShowAbout(() => commandBar.showAbout());
const removeSplitTerminalListener = window.electronAPI.app.onSplitTerminal((direction) => {
  terminalWorkspace.split(direction);
});

function onWelcomePick(): void {
  void repositories.pick();
}
welcomePickButton.addEventListener('click', onWelcomePick);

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
  welcomePickButton.removeEventListener('click', onWelcomePick);
  removeThemeListener();
  removeSplitTerminalListener();
  removeGraphToggleListener();
  removeAboutListener();
  repositories.destroy();
  commandBar.destroy();
  terminalWorkspace.destroy();
  graphPane.destroy();
  graphSplitPane?.destroy();
});

void repositories.initialize();
