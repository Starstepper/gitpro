import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain, Menu } from 'electron';
import {
  IPC_CHANNELS,
  type GitCommitDetailsRequest,
  type GitLogRequest,
  type GitLogResult,
  type RepoRecentResult,
  type RepoState,
  type TerminalSetShellPathResult,
  type TerminalSplitDirection,
  type TerminalStartOptions,
  type TerminalStartResult,
} from '../shared/ipc';
import { resolveGitBashPath, writeGitBashConfig } from './gitBash';
import {
  deleteGitBranch,
  inspectGitRepository,
  readGitBranches,
  readGitCommitDetails,
  readGitLog,
  readRemoteBranches,
} from './gitRunner';
import { PtyManager } from './ptyManager';
import { watchRepository } from './repoWatcher';
import { createRepositorySession } from './repositorySession';
import {
  addRecentRepository,
  MAX_RECENT_REPOSITORIES,
} from './recentRepositories';

const DEV_SERVER_URL = 'http://localhost:5173';
const isDev = process.argv.includes('--dev');

const ptyManager = new PtyManager();
let mainWindow: BrowserWindow | null = null;
let recentRepoPaths: string[] = [];

function getRecentRepositoriesFilePath(): string {
  return path.join(app.getPath('userData'), 'recent-repositories.json');
}

function loadRecentRepositoryPaths(): void {
  try {
    const contents = fs.readFileSync(getRecentRepositoriesFilePath(), 'utf8');
    const parsed: unknown = JSON.parse(contents);
    if (
      !Array.isArray(parsed) ||
      !parsed.every((repoPath): repoPath is string => typeof repoPath === 'string')
    ) {
      throw new Error('Recent repository history has an invalid format.');
    }
    recentRepoPaths = parsed.slice(0, MAX_RECENT_REPOSITORIES);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      recentRepoPaths = [];
      return;
    }
    console.error('Failed to load recent repository history:', error);
    recentRepoPaths = [];
  }
}

function rememberRepository(repoPath: string): void {
  recentRepoPaths = addRecentRepository(recentRepoPaths, repoPath);
  try {
    const filePath = getRecentRepositoriesFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(recentRepoPaths, null, 2), 'utf8');
  } catch (error) {
    console.error('Failed to save recent repository history:', error);
  }
}

async function getRecentRepositoryStates(): Promise<RepoRecentResult> {
  const repositories: RepoState[] = [];
  const validPaths: string[] = [];

  const snapshot = recentRepoPaths;
  for (const repoPath of snapshot) {
    const inspection = await inspectGitRepository(repoPath);
    if (!inspection.ok) {
      if (inspection.reason === 'git-not-found') {
        return { ok: false, error: inspection.error };
      }
      continue;
    }
    repositories.push(inspection.repo);
    validPaths.push(inspection.repo.repoPath);
  }

  if (recentRepoPaths === snapshot && validPaths.length !== snapshot.length) {
    recentRepoPaths = validPaths;
    try {
      const filePath = getRecentRepositoriesFilePath();
      fs.writeFileSync(filePath, JSON.stringify(recentRepoPaths, null, 2), 'utf8');
    } catch (error) {
      console.error('Failed to update recent repository history:', error);
    }
  }

  return { ok: true, repositories };
}

const repositorySession = createRepositorySession({
  inspect: inspectGitRepository,
  watch: watchRepository,
  remember: rememberRepository,
  recentPaths: () => recentRepoPaths,
  onChanged() {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.REPO_CHANGED);
    }
  },
});

function getConfigFilePath(): string {
  return path.join(app.getPath('userData'), 'config.json');
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_START,
    (_event, options: TerminalStartOptions): TerminalStartResult => {
      if (
        !options ||
        typeof options.sessionId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(options.sessionId)
      ) {
        return {
          ok: false,
          error: 'Invalid terminal session identifier.',
          searchedPaths: [],
        };
      }

      const resolution = resolveGitBashPath(getConfigFilePath());
      if (!resolution.ok) {
        return resolution;
      }

      try {
        const targetCwd = options.cwd ?? repositorySession.selectedPath ?? undefined;
        ptyManager.start(
          options.sessionId,
          resolution.shellPath,
          options.cols,
          options.rows,
          {
            onData: (data) => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.TERMINAL_DATA, {
                  sessionId: options.sessionId,
                  data,
                });
              }
            },
            onExit: (exitEvent) => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.TERMINAL_EXIT, exitEvent);
              }
            },
          },
          targetCwd,
        );
        return { ok: true, shellPath: resolution.shellPath };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          ok: false,
          error: `Failed to start Git Bash at "${resolution.shellPath}": ${message}`,
          configuredPath: resolution.shellPath,
          searchedPaths: [resolution.shellPath],
        };
      }
    },
  );

  ipcMain.on(IPC_CHANNELS.TERMINAL_STOP, (_event, sessionId: unknown) => {
    if (typeof sessionId === 'string') {
      ptyManager.stop(sessionId);
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_SET_SHELL_PATH,
    (_event, shellPath: string | null): TerminalSetShellPathResult => {
      const configPath = getConfigFilePath();
      if (shellPath === null || shellPath.trim().length === 0) {
        writeGitBashConfig(configPath, null);
        return { ok: true };
      }

      const normalized = path.normalize(shellPath.trim());
      try {
        if (!fs.statSync(normalized).isFile()) {
          return { ok: false, error: `"${normalized}" is not a file.` };
        }
      } catch {
        return { ok: false, error: `File not found at "${normalized}".` };
      }

      writeGitBashConfig(configPath, normalized);
      return { ok: true };
    },
  );

  ipcMain.handle(IPC_CHANNELS.REPO_PICK, () =>
    repositorySession.pick(async () => {
      const dialogOptions: Electron.OpenDialogOptions = {
        title: 'Select Git Repository Folder',
        properties: ['openDirectory'],
      };
      const result = mainWindow
        ? await dialog.showOpenDialog(mainWindow, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions);
      return result.canceled ? undefined : result.filePaths[0];
    }),
  );

  ipcMain.handle(IPC_CHANNELS.REPO_GET_RECENT, (): Promise<RepoRecentResult> =>
    getRecentRepositoryStates(),
  );

  ipcMain.handle(
    IPC_CHANNELS.REPO_OPEN_RECENT,
    (_event, repoPath: unknown) => repositorySession.openRecent(repoPath),
  );

  ipcMain.handle(IPC_CHANNELS.REPO_GET_STATE, () => repositorySession.getState());

  ipcMain.handle(
    IPC_CHANNELS.REPO_SET_TERMINAL_CWD,
    (_event, cwd: unknown) => repositorySession.setTerminalCwd(cwd),
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_LOG,
    async (_event, request: GitLogRequest): Promise<GitLogResult> => {
      if (!request || typeof request.repoPath !== 'string' || !request.repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      return readGitLog(request.repoPath, request.limit, request.skip);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_COMMIT_DETAILS,
    async (_event, request: GitCommitDetailsRequest) => {
      if (
        !request ||
        typeof request.repoPath !== 'string' ||
        !request.repoPath.trim() ||
        typeof request.hash !== 'string'
      ) {
        return { ok: false, error: 'Invalid commit details request.' };
      }
      return readGitCommitDetails(request.repoPath, request.hash);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_REMOTE_BRANCHES,
    async (_event, repoPath: unknown) => {
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      return readRemoteBranches(repoPath);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_BRANCHES,
    async (_event, repoPath: unknown) => {
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      return readGitBranches(repoPath);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.GIT_DELETE_BRANCH,
    async (_event, repoPath: unknown, branch: unknown) => {
      if (typeof repoPath !== 'string' || !repoPath.trim()) {
        return { ok: false, error: 'No repository path provided.' };
      }
      if (typeof branch !== 'string' || !branch.trim()) {
        return { ok: false, error: 'No local branch name provided.' };
      }
      return deleteGitBranch(repoPath, branch);
    },
  );

  ipcMain.on(
    IPC_CHANNELS.TERMINAL_INPUT,
    (_event, sessionId: unknown, data: unknown) => {
      if (typeof sessionId === 'string' && typeof data === 'string') {
        ptyManager.write(sessionId, data);
      }
    }
  );

  ipcMain.on(
    IPC_CHANNELS.TERMINAL_RESIZE,
    (_event, sessionId: unknown, cols: unknown, rows: unknown) => {
      if (
        typeof sessionId === 'string' &&
        typeof cols === 'number' &&
        typeof rows === 'number'
      ) {
        ptyManager.resize(sessionId, cols, rows);
      }
    },
  );
}

function configureApplicationMenu(): void {
  let graphVisible = true;

  const splitTerminal = (direction: TerminalSplitDirection): void => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_SPLIT_TERMINAL, direction);
    }
  };
  const toggleGraph = (): void => {
    graphVisible = !graphVisible;
    updateApplicationMenu();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.APP_TOGGLE_GRAPH);
    }
  };

  function updateApplicationMenu(): void {
    const menu = Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [{ role: 'close' }, { type: 'separator' }, { role: 'quit' }],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'forceReload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Window',
        submenu: [
          {
            label: graphVisible ? 'Hide graph' : 'Show graph',
            click: toggleGraph,
          },
          { type: 'separator' },
          {
            label: 'Split Vertically',
            click: () => splitTerminal('vertical'),
          },
          {
            label: 'Split Horizontally',
            click: () => splitTerminal('horizontal'),
          },
        ],
      },
      {
        label: 'Help',
        submenu: [
          {
            label: 'About Git Pro',
            click: () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.APP_SHOW_ABOUT);
              }
            },
          },
        ],
      },
    ]);
    Menu.setApplicationMenu(menu);
  }

  ipcMain.on(IPC_CHANNELS.APP_GRAPH_VISIBILITY_CHANGED, (event, visible: unknown) => {
    if (event.sender !== mainWindow?.webContents || typeof visible !== 'boolean') {
      return;
    }
    graphVisible = visible;
    updateApplicationMenu();
  });
  updateApplicationMenu();
}

function createMainWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    title: 'Git Pro',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow = win;

  win.on('closed', () => {
    ptyManager.dispose();
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (isDev) {
    void win.loadURL(DEV_SERVER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  configureApplicationMenu();
  loadRecentRepositoryPaths();
  void repositorySession.restore(getRecentRepositoryStates)
    .catch((error: unknown) => {
      console.error('Failed to restore recent repository history:', error);
    })
    .then(() => {
      registerIpcHandlers();
      createMainWindow();
    });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  repositorySession.destroy();
  ptyManager.dispose();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
