import fs from 'fs';
import path from 'path';
import { app, ipcMain, type BrowserWindow } from 'electron';
import {
  IPC_CHANNELS,
  type TerminalSetShellPathResult,
  type TerminalStartOptions,
  type TerminalStartResult,
} from '../../shared/ipc';
import { resolveGitBashPath, writeGitBashConfig } from '../gitBash';
import type { PtyManager } from '../ptyManager';

function getConfigFilePath(): string {
  return path.join(app.getPath('userData'), 'config.json');
}

export function registerTerminalIpc(
  ptyManager: PtyManager,
  getSelectedPath: () => string | null,
  getWindow: () => BrowserWindow | null,
): void {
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
        const targetCwd = options.cwd ?? getSelectedPath() ?? undefined;
        ptyManager.start(
          options.sessionId,
          resolution.shellPath,
          options.cols,
          options.rows,
          {
            onData: (data) => {
              const mainWindow = getWindow();
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(IPC_CHANNELS.TERMINAL_DATA, {
                  sessionId: options.sessionId,
                  data,
                });
              }
            },
            onExit: (exitEvent) => {
              const mainWindow = getWindow();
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
