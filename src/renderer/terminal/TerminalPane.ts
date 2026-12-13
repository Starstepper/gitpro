import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { parseWorkingDirectoryUri } from './osc7';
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
  runCommand(text: string): void;
  runCommandAndWait(text: string): Promise<void>;
  getWorkingDirectory(): string | undefined;
  setWorkingDirectory(cwd: string): Promise<void>;
  onStateChange(listener: (running: boolean) => void): () => void;
  onCommandEntered(listener: () => void): () => void;
  focus(): void;
  setTheme(theme: ThemeMode): void;
  destroy(): void;
}

function getTerminalTheme(theme: ThemeMode): {
  background: string;
  foreground: string;
  cursor: string;
  cursorAccent: string;
  selectionBackground: string;
  black: string;
  red: string;
  green: string;
  yellow: string;
  blue: string;
  magenta: string;
  cyan: string;
  white: string;
  brightBlack: string;
  brightRed: string;
  brightGreen: string;
  brightYellow: string;
  brightBlue: string;
  brightMagenta: string;
  brightCyan: string;
  brightWhite: string;
} {
  if (theme === 'light') {
    return {
      background: '#ffffff',
      foreground: '#24292f',
      cursor: '#24292f',
      cursorAccent: '#ffffff',
      selectionBackground: 'rgba(9, 105, 218, 0.25)',
      black: '#24292f',
      red: '#cf222e',
      green: '#1a7f37',
      yellow: '#9a6700',
      blue: '#0969da',
      magenta: '#8250df',
      cyan: '#0550ae',
      white: '#6e7781',
      brightBlack: '#57606a',
      brightRed: '#a40e26',
      brightGreen: '#1a7f37',
      brightYellow: '#9a6700',
      brightBlue: '#0550ae',
      brightMagenta: '#6639ba',
      brightCyan: '#0969da',
      brightWhite: '#1f2328',
    };
  }
  return {
    background: '#1b1e25',
    foreground: '#e6edf3',
    cursor: '#e6edf3',
    cursorAccent: '#1b1e25',
    selectionBackground: 'rgba(59, 130, 246, 0.35)',
    black: '#1f2430',
    red: '#f87171',
    green: '#4ade80',
    yellow: '#facc15',
    blue: '#60a5fa',
    magenta: '#c084fc',
    cyan: '#22d3ee',
    white: '#e6edf3',
    brightBlack: '#6b7280',
    brightRed: '#fca5a5',
    brightGreen: '#86efac',
    brightYellow: '#fde047',
    brightBlue: '#93c5fd',
    brightMagenta: '#d8b4fe',
    brightCyan: '#67e8f9',
    brightWhite: '#ffffff',
  };
}

export function createTerminalPane(options: TerminalPaneOptions): TerminalPaneInstance {
  const { autoStart = true, sessionId } = options;

  const root = document.createElement('section');
  root.className = 'terminal-pane';
  root.setAttribute('aria-label', 'Terminal');

  const xtermHost = document.createElement('div');
  xtermHost.className = 'terminal-pane__xterm';

  const errorPanel = document.createElement('div');
  errorPanel.className = 'terminal-pane__error';
  errorPanel.hidden = true;

  const errorTitle = document.createElement('h2');
  errorTitle.className = 'terminal-pane__error-title';
  errorTitle.textContent = 'Git Bash Not Found';

  const errorMessage = document.createElement('p');
  errorMessage.className = 'terminal-pane__error-message';

  const form = document.createElement('form');
  form.className = 'terminal-pane__config-form';

  const pathLabel = document.createElement('label');
  pathLabel.className = 'terminal-pane__config-label';
  pathLabel.textContent = 'Path to Git Bash (bash.exe):';

  const pathInput = document.createElement('input');
  pathInput.type = 'text';
  pathInput.className = 'terminal-pane__config-input';
  pathInput.placeholder = 'C:\\Program Files\\Git\\bin\\bash.exe';
  pathLabel.appendChild(pathInput);

  const actions = document.createElement('div');
  actions.className = 'terminal-pane__config-actions';

  const saveButton = document.createElement('button');
  saveButton.type = 'submit';
  saveButton.className = 'terminal-pane__btn terminal-pane__btn--primary';
  saveButton.textContent = 'Save & Retry';

  const autoButton = document.createElement('button');
  autoButton.type = 'button';
  autoButton.className = 'terminal-pane__btn';
  autoButton.textContent = 'Auto-Detect';

  const formFeedback = document.createElement('p');
  formFeedback.className = 'terminal-pane__config-feedback';
  formFeedback.hidden = true;

  actions.append(saveButton, autoButton);
  form.append(pathLabel, actions, formFeedback);

  const searchedList = document.createElement('ul');
  searchedList.className = 'terminal-pane__searched-list';

  errorPanel.append(errorTitle, errorMessage, form, searchedList);
  root.append(xtermHost, errorPanel);

  const terminal = new Terminal({
    cursorBlink: true,
    disableStdin: false,
    fontFamily: "'Cascadia Mono', 'Consolas', 'Courier New', monospace",
    fontSize: 14,
    lineHeight: 1.25,
    scrollback: 5000,
    theme: getTerminalTheme('dark'),
  });

  const fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);

  let isOpened = false;
  let isPtyRunning = false;
  let currentCwd: string | undefined;
  let lastCols = 0;
  let lastRows = 0;
  let resizeFrameId: number | null = null;
  let isDestroyed = false;

  const stateListeners = new Set<(running: boolean) => void>();
  const enterListeners = new Set<() => void>();
  const promptWaiters = new Set<(ready: boolean) => void>();

  function waitForNextPrompt(): Promise<boolean> {
    return new Promise((resolve) => {
      let timeoutId = 0;
      const finish = (ready: boolean): void => {
        window.clearTimeout(timeoutId);
        promptWaiters.delete(finish);
        resolve(ready);
      };
      promptWaiters.add(finish);
      timeoutId = window.setTimeout(() => finish(false), 180_000);
    });
  }

  function resolvePromptWaiters(ready: boolean): void {
    for (const resolve of promptWaiters) {
      resolve(ready);
    }
  }

  function setPtyRunning(running: boolean): void {
    if (isPtyRunning === running) {
      return;
    }
    isPtyRunning = running;
    for (const listener of stateListeners) {
      listener(running);
    }
  }

  terminal.attachCustomKeyEventHandler((event: KeyboardEvent) => {
    if (event.type !== 'keydown') {
      return true;
    }

    if (
      event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      event.key.toLowerCase() === 'd'
    ) {
      event.preventDefault();
      options.onCloseRequest?.();
      return false;
    }

    if (
      event.code === 'Space' &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      isPtyRunning
    ) {
      event.preventDefault();
      window.electronAPI.terminal.sendInput(sessionId, ' ');
      return false;
    }

    if (event.ctrlKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'c' && (event.shiftKey || terminal.hasSelection())) {
        const selection = terminal.getSelection();
        if (selection) {
          void navigator.clipboard.writeText(selection).catch(() => undefined);
          terminal.clearSelection();
        }
        return false;
      }

      if (key === 'v' && event.shiftKey) {
        event.preventDefault();
        pasteFromClipboard();
        return false;
      }
    }

    return true;
  });

  function pasteFromClipboard(): void {
    if (!isPtyRunning) {
      return;
    }
    terminal.focus();
    void navigator.clipboard
      .readText()
      .then((text) => {
        if (text && isPtyRunning) {
          terminal.paste(text);
          terminal.focus();
        }
      })
      .catch(() => undefined);
  }

  const onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (terminal.hasSelection()) {
      const selection = terminal.getSelection();
      if (selection) {
        void navigator.clipboard.writeText(selection).catch(() => undefined);
        terminal.clearSelection();
      }
      return;
    }

    pasteFromClipboard();
  };
  xtermHost.addEventListener('contextmenu', onContextMenu);

  const onMiddleMouseDown = (event: MouseEvent): void => {
    if (event.button !== 1) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pasteFromClipboard();
  };
  xtermHost.addEventListener('mousedown', onMiddleMouseDown, true);

  const dataDisposable = terminal.onData((data: string) => {
    if (isPtyRunning) {
      window.electronAPI.terminal.sendInput(sessionId, data);
      if (data.includes('\r') || data.includes('\n')) {
        for (const listener of enterListeners) {
          listener();
        }
      }
    }
  });

  let lastReportedCwd: string | null = null;
  const cwdDisposable = terminal.parser.registerOscHandler(7, (payload) => {
    const cwd = parseWorkingDirectoryUri(payload);
    if (cwd) {
      currentCwd = cwd;
      resolvePromptWaiters(true);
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
      resolvePromptWaiters(false);
      terminal.writeln(
        `\r\n\x1b[33m[Git Bash exited with code ${event.exitCode}]\x1b[0m`,
      );
    }
  });

  function showError(message: string, searchedPaths: string[], configuredPath?: string): void {
    errorPanel.hidden = false;
    xtermHost.hidden = true;
    errorMessage.textContent = message;
    if (configuredPath) {
      pathInput.value = configuredPath;
    }
    searchedList.replaceChildren();
    if (searchedPaths.length > 0) {
      const heading = document.createElement('li');
      heading.className = 'terminal-pane__searched-heading';
      heading.textContent = 'Checked paths:';
      searchedList.appendChild(heading);

      for (const candidate of searchedPaths) {
        const item = document.createElement('li');
        item.textContent = candidate;
        searchedList.appendChild(item);
      }
    }
  }

  function showTerminal(): void {
    errorPanel.hidden = true;
    xtermHost.hidden = false;
    formFeedback.hidden = true;
  }

  function ensureOpened(): void {
    if (!isOpened) {
      terminal.open(xtermHost);
      resizeObserver.observe(xtermHost);
      isOpened = true;
    }
  }

  function syncSize(): void {
    if (isDestroyed || !isOpened || xtermHost.hidden) {
      return;
    }
    if (xtermHost.clientWidth === 0 || xtermHost.clientHeight === 0) {
      return;
    }
    fitAddon.fit();
    if (
      isPtyRunning &&
      (terminal.cols !== lastCols || terminal.rows !== lastRows)
    ) {
      lastCols = terminal.cols;
      lastRows = terminal.rows;
      window.electronAPI.terminal.resize(sessionId, terminal.cols, terminal.rows);
    }
  }

  async function startSession(): Promise<void> {
    lastReportedCwd = null;
    showTerminal();
    ensureOpened();
    fitAddon.fit();
    const cols = Math.max(1, terminal.cols);
    const rows = Math.max(1, terminal.rows);
    lastCols = cols;
    lastRows = rows;

    const result = await window.electronAPI.terminal.start({
      sessionId,
      cols,
      rows,
      cwd: currentCwd,
    });
    if (isDestroyed) {
      return;
    }

    if (!result.ok) {
      setPtyRunning(false);
      showError(result.error, result.searchedPaths, result.configuredPath);
      return;
    }

    setPtyRunning(true);
    syncSize();
    terminal.focus();
  }

  const onFormSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    const enteredPath = pathInput.value.trim();
    if (!enteredPath) {
      formFeedback.hidden = false;
      formFeedback.textContent = 'Please enter a path to bash.exe.';
      return;
    }

    void window.electronAPI.terminal.setShellPath(enteredPath).then((res) => {
      if (!res.ok) {
        formFeedback.hidden = false;
        formFeedback.textContent = res.error ?? 'Invalid path.';
        return;
      }
      formFeedback.hidden = true;
      void startSession();
    });
  };

  const onAutoDetectClick = (): void => {
    void window.electronAPI.terminal.setShellPath(null).then(() => {
      pathInput.value = '';
      formFeedback.hidden = true;
      void startSession();
    });
  };

  form.addEventListener('submit', onFormSubmit);
  autoButton.addEventListener('click', onAutoDetectClick);

  const resizeObserver = new ResizeObserver(() => {
    if (resizeFrameId !== null) {
      cancelAnimationFrame(resizeFrameId);
    }
    resizeFrameId = requestAnimationFrame(() => {
      resizeFrameId = null;
      syncSize();
    });
  });

  if (autoStart) {
    ensureOpened();
    void startSession();
  }

  return {
    element: root,
    isRunning(): boolean {
      return isPtyRunning;
    },
    insertText(text: string): void {
      if (!isPtyRunning) {
        return;
      }
      const withoutTrailingNewlines = text.replace(/[\r\n]+$/, '');
      window.electronAPI.terminal.sendInput(sessionId, withoutTrailingNewlines);
      terminal.focus();
    },
    runCommand(text: string): void {
      if (!isPtyRunning) {
        return;
      }
      const command = text.replace(/[\r\n]+$/, '');
      window.electronAPI.terminal.sendInput(sessionId, `\x01\x0b${command}\r`);
      terminal.focus();
    },
    async runCommandAndWait(text: string): Promise<void> {
      if (!isPtyRunning) {
        throw new Error('Terminal session is not running.');
      }
      const command = text.replace(/[\r\n]+$/, '');
      const promptReady = waitForNextPrompt();
      window.electronAPI.terminal.sendInput(sessionId, `\x01\x0b${command}\r`);
      terminal.focus();
      if (!(await promptReady)) {
        throw new Error(
          isPtyRunning
            ? `Timed out waiting for the terminal prompt after "${command}".`
            : 'Terminal session ended before the command completed.',
        );
      }
    },
    getWorkingDirectory(): string | undefined {
      return currentCwd;
    },
    async setWorkingDirectory(cwd: string): Promise<void> {
      const normalizedNext = cwd.toLowerCase();
      if (isPtyRunning && currentCwd && currentCwd.toLowerCase() === normalizedNext) {
        terminal.focus();
        return;
      }
      currentCwd = cwd;
      if (isDestroyed) {
        return;
      }
      if (isOpened) {
        terminal.reset();
      }
      await startSession();
    },
    onStateChange(listener: (running: boolean) => void): () => void {
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
    onCommandEntered(listener: () => void): () => void {
      enterListeners.add(listener);
      return () => {
        enterListeners.delete(listener);
      };
    },
    focus(): void {
      terminal.focus();
    },
    setTheme(theme: ThemeMode): void {
      terminal.options.theme = getTerminalTheme(theme);
    },
    destroy(): void {
      isDestroyed = true;
      resolvePromptWaiters(false);
      if (resizeFrameId !== null) {
        cancelAnimationFrame(resizeFrameId);
      }
      stateListeners.clear();
      enterListeners.clear();
      resizeObserver.disconnect();
      xtermHost.removeEventListener('contextmenu', onContextMenu);
      xtermHost.removeEventListener('mousedown', onMiddleMouseDown, true);
      form.removeEventListener('submit', onFormSubmit);
      autoButton.removeEventListener('click', onAutoDetectClick);
      dataDisposable.dispose();
      cwdDisposable.dispose();
      removeDataListener();
      removeExitListener();
      window.electronAPI.terminal.stop(sessionId);
      terminal.dispose();
      root.remove();
    },
  };
}
