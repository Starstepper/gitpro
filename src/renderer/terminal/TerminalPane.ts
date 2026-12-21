import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { getTerminalTheme } from './terminalTheme';
import { createTerminalErrorView } from './TerminalErrorView';
import { createTerminalResize } from './terminalResize';
import { createTerminalSession } from './terminalSession';
import { bindTerminalInput } from './terminalInput';
import type { ThemeMode } from '../theme';

export interface TerminalPaneOptions {
  sessionId: string;
  autoStart?: boolean;
  onWorkingDirectoryChange?(cwd: string): void;
  onCloseRequest?(): void;
}

export interface TerminalPaneInstance {
  element: HTMLElement;
  isRunning(): boolean;
  insertText(text: string): void;
  getWorkingDirectory(): string | undefined;
  setWorkingDirectory(cwd: string): Promise<void>;
  onStateChange(listener: (running: boolean) => void): () => void;
  onCommandEntered(listener: () => void): () => void;
  focus(): void;
  setTheme(theme: ThemeMode): void;
  destroy(): void;
}

export function createTerminalPane(options: TerminalPaneOptions): TerminalPaneInstance {
  const { autoStart = true, sessionId } = options;

  const root = document.createElement('section');
  root.className = 'terminal-pane';
  root.setAttribute('aria-label', 'Terminal');

  const xtermHost = document.createElement('div');
  xtermHost.className = 'terminal-pane__xterm';

  const terminal = new Terminal({
    cursorBlink: true,
    disableStdin: false,
    fontFamily: "'Cascadia Mono', 'Consolas', 'Courier New', monospace",
    fontSize: 14,
    lineHeight: 1.25,
    scrollback: 5000,
    theme: getTerminalTheme('dark'),
  });

  let isDestroyed = false;
  const errorView = createTerminalErrorView(xtermHost, startSession);
  root.append(xtermHost, errorView.element);
  const session = createTerminalSession(terminal, options);
  const resize = createTerminalResize(terminal, xtermHost, sessionId, session.isRunning);
  const input = bindTerminalInput(
    terminal, xtermHost, sessionId, session.isRunning, options.onCloseRequest,
  );

  async function startSession(): Promise<void> {
    errorView.showTerminal();
    const { cols, rows } = resize.openAndFit();
    const result = await session.start(cols, rows);
    if (isDestroyed) {
      return;
    }
    if (!result.ok) {
      errorView.showError(result.error, result.searchedPaths, result.configuredPath);
      return;
    }
    resize.syncSize();
    terminal.focus();
  }

  if (autoStart) {
    void startSession();
  }

  return {
    element: root,
    isRunning: session.isRunning,
    insertText: input.insertText,
    getWorkingDirectory: session.getWorkingDirectory,
    async setWorkingDirectory(cwd: string): Promise<void> {
      if (isDestroyed) {
        return;
      }
      if (session.isRunning() && session.getWorkingDirectory()?.toLowerCase() === cwd.toLowerCase()) {
        terminal.focus();
        return;
      }
      session.setWorkingDirectory(cwd);
      if (resize.opened) {
        terminal.reset();
      }
      await startSession();
    },
    onStateChange: session.onStateChange,
    onCommandEntered: input.onCommandEntered,
    focus(): void {
      terminal.focus();
    },
    setTheme(theme: ThemeMode): void {
      terminal.options.theme = getTerminalTheme(theme);
    },
    destroy(): void {
      isDestroyed = true;
      input.destroy();
      resize.destroy();
      errorView.destroy();
      session.destroy();
      terminal.dispose();
      root.remove();
    },
  };
}
