import fs from 'fs';
import path from 'path';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import {
  IPC_CHANNELS,
  type GitCommitDetailsRequest,
  type GitLogRequest,
  type GitLogResult,
  type RepoGetStateResult,
  type RepoPickResult,
  type TerminalSetShellPathResult,
  type TerminalStartOptions,
  type TerminalStartResult,
} from '../shared/ipc';
import { resolveGitBashPath, writeGitBashConfig } from './gitBash';
import { inspectGitRepository, readGitCommitDetails, readGitLog } from './gitRunner';
import { PtyManager } from './ptyManager';
import { watchRepository, type RepositoryWatcher } from './repoWatcher';

const DEV_SERVER_URL = 'http://localhost:5173';
const isDev = process.argv.includes('--dev');

const ptyManager = new PtyManager();
let mainWindow: BrowserWindow | null = null;
let selectedRepoPath: string | null = null;
let repositoryWatcher: RepositoryWatcher | null = null;
let watcherGeneration = 0;
let terminalRepoUpdateQueue = Promise.resolve();

function clearSelectedRepository(): void {
  selectedRepoPath = null;
  watcherGeneration += 1;
  repositoryWatcher?.close();
  repositoryWatcher = null;
}

function watchSelectedRepository(repoPath: string): void {
  const generation = ++watcherGeneration;
  repositoryWatcher?.close();
  repositoryWatcher = null;

  void watchRepository(
    repoPath,
    () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.REPO_CHANGED);
      }
    },
    (error) => {
      console.error(`Repository watcher error for "${repoPath}":`, error);
    },
  ).then(
    (watcher) => {
      if (generation !== watcherGeneration) {
        watcher.close();
        return;
      }
      repositoryWatcher = watcher;
    },
    (error: unknown) => {
      console.error(`Failed to watch repository "${repoPath}":`, error);
    },
  );
}

function setRepositoryFromTerminalCwd(cwd: unknown): Promise<RepoGetStateResult> {
  if (typeof cwd !== 'string' || cwd.trim().length === 0) {
    return Promise.resolve({ ok: false, error: 'Terminal working directory is invalid.' });
  }

  const result = terminalRepoUpdateQueue.then(async (): Promise<RepoGetStateResult> => {
    const inspection = await inspectGitRepository(cwd);
    if (!inspection.ok) {
      if (inspection.reason === 'not-repository') {
        clearSelectedRepository();
        return { ok: true, repo: null };
      }
      return { ok: false, error: inspection.error };
    }

    const nextRepoPath = inspection.repo.repoPath;
    if (
      !selectedRepoPath ||
      path.resolve(selectedRepoPath).toLowerCase() !== path.resolve(nextRepoPath).toLowerCase()
    ) {
      selectedRepoPath = nextRepoPath;
      watchSelectedRepository(nextRepoPath);
    }
    return { ok: true, repo: inspection.repo };
  });
  terminalRepoUpdateQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function getConfigFilePath(): string {
  return path.join(app.getPath('userData'), 'config.json');
}

function registerIpcHandlers(): void {
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_START,
    (_event, options: TerminalStartOptions): TerminalStartResult => {
      const resolution = resolveGitBashPath(getConfigFilePath());
      if (!resolution.ok) {
        return resolution;
      }

      try {
        const targetCwd = options.cwd ?? selectedRepoPath ?? undefined;
        ptyManager.start(
          resolution.shellPath,
          options.cols,
          options.rows,
          {
            onData: (data) => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.TERMINAL_DATA, data);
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

  ipcMain.handle(IPC_CHANNELS.REPO_PICK, async (): Promise<RepoPickResult> => {
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Select Git Repository Folder',
      properties: ['openDirectory'],
    };

    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);

    if (result.canceled || result.filePaths.length === 0) {
      return { ok: true, canceled: true };
    }

    const pickedPath = result.filePaths[0];
    const inspection = await inspectGitRepository(pickedPath);
    if (!inspection.ok) {
      return { ok: false, error: inspection.error };
    }

    selectedRepoPath = inspection.repo.repoPath;
    watchSelectedRepository(selectedRepoPath);
    return { ok: true, canceled: false, repo: inspection.repo };
  });

  ipcMain.handle(IPC_CHANNELS.REPO_GET_STATE, async (): Promise<RepoGetStateResult> => {
    if (!selectedRepoPath) {
      return { ok: true, repo: null };
    }

    const inspection = await inspectGitRepository(selectedRepoPath);
    if (!inspection.ok) {
      return { ok: false, error: inspection.error };
    }

    selectedRepoPath = inspection.repo.repoPath;
    return { ok: true, repo: inspection.repo };
  });

  ipcMain.handle(
    IPC_CHANNELS.REPO_SET_TERMINAL_CWD,
    (_event, cwd: unknown): Promise<RepoGetStateResult> => setRepositoryFromTerminalCwd(cwd),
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

  ipcMain.on(IPC_CHANNELS.TERMINAL_INPUT, (_event, data: unknown) => {
    if (typeof data === 'string') {
      ptyManager.write(data);
    }
  });

  ipcMain.on(IPC_CHANNELS.TERMINAL_RESIZE, (_event, cols: unknown, rows: unknown) => {
    if (typeof cols === 'number' && typeof rows === 'number') {
      ptyManager.resize(cols, rows);
    }
  });
}

function createMainWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    title: 'GitGraphTerminal',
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
  registerIpcHandlers();
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  watcherGeneration += 1;
  repositoryWatcher?.close();
  repositoryWatcher = null;
  ptyManager.dispose();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
