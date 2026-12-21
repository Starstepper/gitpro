import type { Terminal } from '@xterm/xterm';
import type { TerminalPaneOptions } from './TerminalPane';
import { parseWorkingDirectoryUri } from './osc7';

export function createTerminalSession(terminal: Terminal, options: TerminalPaneOptions) {
  const { sessionId } = options;
  let destroyed = false;
  let isPtyRunning = false;
  let currentCwd: string | undefined;
  const stateListeners = new Set<(running: boolean) => void>();

  function setPtyRunning(running: boolean): void {
    if (isPtyRunning === running) {
      return;
    }
    isPtyRunning = running;
    for (const listener of stateListeners) {
      listener(running);
    }
  }

  let lastReportedCwd: string | null = null;
  const cwdDisposable = terminal.parser.registerOscHandler(7, (payload) => {
    const cwd = parseWorkingDirectoryUri(payload);
    if (cwd) {
      currentCwd = cwd;
      if (cwd.toLowerCase() !== lastReportedCwd?.toLowerCase()) {
        lastReportedCwd = cwd;
        options.onWorkingDirectoryChange?.(cwd);
      }
    }
    return true;
  });

  const removeDataListener = window.electronAPI.terminal.onData(({ sessionId: id, data }) => {
    if (id === sessionId) {
      terminal.write(data);
    }
  });

  const removeExitListener = window.electronAPI.terminal.onExit((event) => {
    if (event.sessionId === sessionId) {
      setPtyRunning(false);
      terminal.writeln(
        `\r\n\x1b[33m[Git Bash exited with code ${event.exitCode}]\x1b[0m`,
      );
    }
  });

  return {
    isRunning: () => isPtyRunning,
    getWorkingDirectory: () => currentCwd,
    setWorkingDirectory(cwd: string): void {
      currentCwd = cwd;
    },
    async start(cols: number, rows: number) {
      // The selected directory is already displayed. Only sync the first
      // prompt if Git Bash actually started somewhere else.
      lastReportedCwd = currentCwd ?? null;
      const result = await window.electronAPI.terminal.start({
        sessionId, cols, rows, cwd: currentCwd,
      });
      if (!destroyed) {
        setPtyRunning(result.ok);
      }
      return result;
    },
    onStateChange(listener: (running: boolean) => void): () => void {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
    destroy(): void {
      destroyed = true;
      isPtyRunning = false;
      stateListeners.clear();
      cwdDisposable.dispose();
      removeDataListener();
      removeExitListener();
      window.electronAPI.terminal.stop(sessionId);
    },
  };
}
