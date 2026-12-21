import path from 'path';
import { app, BrowserWindow } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc';
import { configureApplicationMenu } from './applicationMenu';
import { inspectGitRepository } from './gitRunner';
import { registerGitIpc } from './ipc/git';
import { registerRepoIpc } from './ipc/repo';
import { registerTerminalIpc } from './ipc/terminal';
import { PtyManager } from './ptyManager';
import {
  getRecentRepositoryPaths,
  getRecentRepositoryStates,
  loadRecentRepositoryPaths,
  rememberRepository,
} from './recentRepositoryStore';
import { watchRepository } from './repoWatcher';
import { createRepositorySession } from './repositorySession';

const DEV_SERVER_URL = 'http://localhost:5173';
const isDev = process.argv.includes('--dev');

const ptyManager = new PtyManager();
let mainWindow: BrowserWindow | null = null;
const getWindow = () => mainWindow;

const repositorySession = createRepositorySession({
  inspect: inspectGitRepository,
  watch: watchRepository,
  remember: rememberRepository,
  recentPaths: getRecentRepositoryPaths,
  onChanged() {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.REPO_CHANGED);
    }
  },
});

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
  configureApplicationMenu(getWindow);
  loadRecentRepositoryPaths();
  void repositorySession.restore(getRecentRepositoryStates)
    .catch((error: unknown) => {
      console.error('Failed to restore recent repository history:', error);
    })
    .then(() => {
      registerTerminalIpc(ptyManager, () => repositorySession.selectedPath, getWindow);
      registerRepoIpc(repositorySession, getWindow);
      registerGitIpc();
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
