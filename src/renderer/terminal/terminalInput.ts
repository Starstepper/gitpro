import type { Terminal } from '@xterm/xterm';
import { insertSuggestion } from './commandInput';

export function bindTerminalInput(
  terminal: Terminal,
  xtermHost: HTMLElement,
  sessionId: string,
  isRunning: () => boolean,
  onCloseRequest?: () => void,
) {
  const enterListeners = new Set<() => void>();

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
      onCloseRequest?.();
      return false;
    }

    if (
      event.code === 'Space' &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      isRunning()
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
    if (!isRunning()) {
      return;
    }
    terminal.focus();
    void navigator.clipboard
      .readText()
      .then((text) => {
        if (text && isRunning()) {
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
    if (isRunning()) {
      window.electronAPI.terminal.sendInput(sessionId, data);
      if (data.includes('\r') || data.includes('\n')) {
        for (const listener of enterListeners) {
          listener();
        }
      }
    }
  });

  return {
    insertText(text: string): void {
      if (!isRunning()) {
        return;
      }
      insertSuggestion(
        text,
        (data) => window.electronAPI.terminal.sendInput(sessionId, data),
        () => terminal.focus(),
      );
    },
    onCommandEntered(listener: () => void): () => void {
      enterListeners.add(listener);
      return () => {
        enterListeners.delete(listener);
      };
    },
    destroy(): void {
      enterListeners.clear();
      xtermHost.removeEventListener('contextmenu', onContextMenu);
      xtermHost.removeEventListener('mousedown', onMiddleMouseDown, true);
      dataDisposable.dispose();
    },
  };
}
