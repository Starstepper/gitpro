export const IPC_CHANNELS = {
  TERMINAL_START: 'terminal:start',
  TERMINAL_INPUT: 'terminal:input',
  TERMINAL_RESIZE: 'terminal:resize',
  TERMINAL_DATA: 'terminal:data',
  TERMINAL_EXIT: 'terminal:exit',
  TERMINAL_SET_SHELL_PATH: 'terminal:set-shell-path',
} as const;

export interface TerminalStartOptions {
  cols: number;
  rows: number;
}

export type TerminalStartResult =
  | { ok: true; shellPath: string }
  | {
      ok: false;
      error: string;
      configuredPath?: string;
      searchedPaths: string[];
    };

export interface TerminalSetShellPathResult {
  ok: boolean;
  error?: string;
}

export interface TerminalExitEvent {
  exitCode: number;
  signal?: number;
}

export interface ElectronAPI {
  terminal: {
    start(options: TerminalStartOptions): Promise<TerminalStartResult>;
    setShellPath(shellPath: string | null): Promise<TerminalSetShellPathResult>;
    sendInput(data: string): void;
    resize(cols: number, rows: number): void;
    onData(listener: (data: string) => void): () => void;
    onExit(listener: (event: TerminalExitEvent) => void): () => void;
  };
}
