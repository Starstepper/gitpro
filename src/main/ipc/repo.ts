import { dialog, ipcMain, type BrowserWindow } from 'electron';
import { IPC_CHANNELS, type RepoRecentResult } from '../../shared/ipc';
import { getRecentRepositoryStates } from '../recentRepositoryStore';
import type { createRepositorySession } from '../repositorySession';

export function registerRepoIpc(
  repositorySession: ReturnType<typeof createRepositorySession>,
  getWindow: () => BrowserWindow | null,
  restored: Promise<void>,
): void {
  ipcMain.handle(IPC_CHANNELS.REPO_PICK, () =>
    repositorySession.pick(async () => {
      const dialogOptions: Electron.OpenDialogOptions = {
        title: 'Select Git Repository Folder',
        properties: ['openDirectory'],
      };
      const mainWindow = getWindow();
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

  ipcMain.handle(IPC_CHANNELS.REPO_GET_STATE, async () => {
    // The renderer starts in parallel with Git. Wait only for the first valid path.
    await restored;
    return repositorySession.getState();
  });

  ipcMain.handle(
    IPC_CHANNELS.REPO_SET_TERMINAL_CWD,
    (_event, cwd: unknown) => repositorySession.setTerminalCwd(cwd),
  );
}
