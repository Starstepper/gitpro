import { FitAddon } from '@xterm/addon-fit';
import type { Terminal } from '@xterm/xterm';

export function createTerminalResize(
  terminal: Terminal,
  xtermHost: HTMLElement,
  sessionId: string,
  isRunning: () => boolean,
) {
  const fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);

  let isOpened = false;
  let lastCols = 0;
  let lastRows = 0;
  let resizeFrameId: number | null = null;
  let isDestroyed = false;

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
      isRunning() &&
      (terminal.cols !== lastCols || terminal.rows !== lastRows)
    ) {
      lastCols = terminal.cols;
      lastRows = terminal.rows;
      window.electronAPI.terminal.resize(sessionId, terminal.cols, terminal.rows);
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    if (resizeFrameId !== null) {
      cancelAnimationFrame(resizeFrameId);
    }
    resizeFrameId = requestAnimationFrame(() => {
      resizeFrameId = null;
      syncSize();
    });
  });

  return {
    get opened() { return isOpened; },
    syncSize,
    openAndFit() {
      ensureOpened();
      fitAddon.fit();
      lastCols = Math.max(1, terminal.cols);
      lastRows = Math.max(1, terminal.rows);
      return { cols: lastCols, rows: lastRows };
    },
    destroy(): void {
      isDestroyed = true;
      if (resizeFrameId !== null) {
        cancelAnimationFrame(resizeFrameId);
      }
      resizeObserver.disconnect();
    },
  };
}
