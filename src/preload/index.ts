import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  IPC_CHANNELS,
  type ElectronAPI,
  type GitCommitDetailsRequest,
  type GitLogRequest,
  type TerminalDataEvent,
  type TerminalExitEvent,
  type TerminalSplitDirection,
  type TerminalStartOptions,
} from '../shared/ipc';

const api: ElectronAPI = {
  app: {
    onShowAbout: (listener: () => void) => {
      const handler = (): void => {
        listener();
      };
      ipcRenderer.on(IPC_CHANNELS.APP_SHOW_ABOUT, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.APP_SHOW_ABOUT, handler);
      };
    },
    onSplitTerminal: (listener: (direction: TerminalSplitDirection) => void) => {
      const handler = (_event: IpcRendererEvent, direction: unknown): void => {
        if (direction === 'vertical' || direction === 'horizontal') {
          listener(direction);
        }
      };
      ipcRenderer.on(IPC_CHANNELS.APP_SPLIT_TERMINAL, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.APP_SPLIT_TERMINAL, handler);
      };
    },
    onToggleGraph: (listener: () => void) => {
      const handler = (): void => {
        listener();
      };
      ipcRenderer.on(IPC_CHANNELS.APP_TOGGLE_GRAPH, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.APP_TOGGLE_GRAPH, handler);
      };
    },
    reportGraphVisibility: (visible: boolean) => {
      ipcRenderer.send(IPC_CHANNELS.APP_GRAPH_VISIBILITY_CHANGED, visible);
    },
  },
  terminal: {
    start: (options: TerminalStartOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_START, options),
    stop: (sessionId: string) => {
      ipcRenderer.send(IPC_CHANNELS.TERMINAL_STOP, sessionId);
    },
    setShellPath: (shellPath: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_SET_SHELL_PATH, shellPath),
    sendInput: (sessionId: string, data: string) => {
      ipcRenderer.send(IPC_CHANNELS.TERMINAL_INPUT, sessionId, data);
    },
    resize: (sessionId: string, cols: number, rows: number) => {
      ipcRenderer.send(IPC_CHANNELS.TERMINAL_RESIZE, sessionId, cols, rows);
    },
    onData: (listener: (event: TerminalDataEvent) => void) => {
      const handler = (_event: IpcRendererEvent, data: TerminalDataEvent): void => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.TERMINAL_DATA, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_DATA, handler);
      };
    },
    onExit: (listener: (event: TerminalExitEvent) => void) => {
      const handler = (_event: IpcRendererEvent, event: TerminalExitEvent): void => {
        listener(event);
      };
      ipcRenderer.on(IPC_CHANNELS.TERMINAL_EXIT, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_EXIT, handler);
      };
    },
  },
  repo: {
    pick: () => ipcRenderer.invoke(IPC_CHANNELS.REPO_PICK),
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.REPO_GET_STATE),
    getRecent: () => ipcRenderer.invoke(IPC_CHANNELS.REPO_GET_RECENT),
    openRecent: (repoPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.REPO_OPEN_RECENT, repoPath),
    setTerminalCwd: (cwd: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.REPO_SET_TERMINAL_CWD, cwd),
    onChanged: (listener: () => void) => {
      const handler = (): void => {
        listener();
      };
      ipcRenderer.on(IPC_CHANNELS.REPO_CHANGED, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.REPO_CHANGED, handler);
      };
    },
  },
  git: {
    getLog: (request: GitLogRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.GIT_LOG, request),
    getCommitDetails: (request: GitCommitDetailsRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.GIT_COMMIT_DETAILS, request),
    getBranches: (repoPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GIT_BRANCHES, repoPath),
    deleteBranch: (repoPath: string, branch: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GIT_DELETE_BRANCH, repoPath, branch),
    getRemoteBranches: (repoPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GIT_REMOTE_BRANCHES, repoPath),
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);
