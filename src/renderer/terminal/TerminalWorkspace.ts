import { createSplitPane, type SplitPaneInstance } from '../layout/SplitPane';
import type { TerminalSplitDirection } from '../../shared/ipc';
import type { ThemeMode } from '../theme';
import { findTerminalInDirection, type TerminalArrowDirection } from './navigation';
import { createTerminalPane, type TerminalPaneInstance } from './TerminalPane';

const ARROW_DIRECTIONS: Partial<Record<string, TerminalArrowDirection>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

export interface TerminalWorkspaceOptions {
  onWorkingDirectoryChange(cwd: string): void;
  onGraphVisibilityChange(visible: boolean): void;
}

export interface TerminalWorkspaceInstance {
  element: HTMLElement;
  controls: HTMLElement;
  isRunning(): boolean;
  insertText(text: string): void;
  runCommand(text: string): void;
  runCommandAndWait(text: string): Promise<void>;
  split(direction: TerminalSplitDirection): void;
  setWorkingDirectory(cwd: string): Promise<void>;
  onStateChange(listener: (running: boolean) => void): () => void;
  onCommandEntered(listener: () => void): () => void;
  setTheme(theme: ThemeMode): void;
  destroy(): void;
}

interface TerminalRecord {
  kind: 'terminal';
  pane: TerminalPaneInstance;
  wrapper: HTMLDivElement;
  parent: TerminalSplit | null;
}

interface TerminalSplit {
  kind: 'split';
  element: HTMLDivElement;
  layout: SplitPaneInstance;
  first: TerminalNode;
  second: TerminalNode;
  parent: TerminalSplit | null;
}

type TerminalNode = TerminalRecord | TerminalSplit;

export function createTerminalWorkspace(
  options: TerminalWorkspaceOptions,
): TerminalWorkspaceInstance {
  const root = document.createElement('section');
  root.className = 'terminal-workspace';
  root.setAttribute('aria-label', 'Terminal workspace');

  const controls = document.createElement('div');
  controls.className = 'terminal-workspace__controls';

  const graphButton = document.createElement('button');
  graphButton.type = 'button';
  graphButton.className = 'command-bar__btn';
  graphButton.textContent = 'Hide graph';
  graphButton.setAttribute('aria-pressed', 'false');

  controls.appendChild(graphButton);

  const body = document.createElement('div');
  body.className = 'terminal-workspace__body';
  root.appendChild(body);

  const emptyState = document.createElement('div');
  emptyState.className = 'terminal-workspace__empty';
  const emptyMessage = document.createElement('p');
  emptyMessage.textContent = 'No terminal is open.';
  const newTerminalButton = document.createElement('button');
  newTerminalButton.type = 'button';
  newTerminalButton.className = 'command-bar__btn';
  newTerminalButton.textContent = 'New terminal';
  emptyState.append(emptyMessage, newTerminalButton);

  const records: TerminalRecord[] = [];
  const stateListeners = new Set<(running: boolean) => void>();
  const commandEnteredListeners = new Set<() => void>();
  let activeRecord: TerminalRecord | null = null;
  let layoutRoot: TerminalNode | null = null;
  let lastWorkingDirectory: string | undefined;
  let nextSessionId = 1;
  let graphVisible = true;
  let currentTheme: ThemeMode = 'dark';

  function notifyStateChange(): void {
    const running = activeRecord?.pane.isRunning() ?? false;
    for (const listener of stateListeners) {
      listener(running);
    }
  }

  function setActive(record: TerminalRecord): void {
    if (activeRecord === record) {
      return;
    }
    activeRecord = record;
    for (const item of records) {
      item.wrapper.classList.toggle('terminal-workspace__leaf--active', item === record);
    }
    notifyStateChange();
    const cwd = record.pane.getWorkingDirectory();
    if (cwd) {
      lastWorkingDirectory = cwd;
      options.onWorkingDirectoryChange(cwd);
    }
  }

  function createRecord(): TerminalRecord {
    const sessionId = `terminal-${nextSessionId++}`;
    let record: TerminalRecord;
    const pane = createTerminalPane({
      sessionId,
      autoStart: false,
      onWorkingDirectoryChange: (cwd) => {
        if (activeRecord === record) {
          lastWorkingDirectory = cwd;
          options.onWorkingDirectoryChange(cwd);
        }
      },
      onCloseRequest: () => closeRecord(record),
    });
    pane.setTheme(currentTheme);
    const wrapper = document.createElement('div');
    wrapper.className = 'terminal-workspace__leaf';
    wrapper.appendChild(pane.element);
    record = { kind: 'terminal', pane, wrapper, parent: null };
    wrapper.addEventListener('pointerdown', () => setActive(record));
    pane.onStateChange(() => {
      if (activeRecord === record) {
        notifyStateChange();
      }
    });
    pane.onCommandEntered(() => {
      if (activeRecord === record) {
        for (const listener of commandEnteredListeners) {
          listener();
        }
      }
    });
    records.push(record);
    return record;
  }

  function getFirstRecord(node: TerminalNode): TerminalRecord {
    return node.kind === 'terminal' ? node : getFirstRecord(node.first);
  }

  function closeRecord(record: TerminalRecord): void {
    const recordIndex = records.indexOf(record);
    if (recordIndex === -1) {
      return;
    }

    let nextActive: TerminalRecord | null = null;
    const parent = record.parent;
    if (parent) {
      const sibling = parent.first === record ? parent.second : parent.first;
      const grandparent = parent.parent;
      const siblingElement = sibling.kind === 'terminal' ? sibling.wrapper : sibling.element;
      siblingElement.remove();
      parent.element.replaceWith(siblingElement);
      parent.layout.destroy();
      sibling.parent = grandparent;
      if (grandparent) {
        if (grandparent.first === parent) {
          grandparent.first = sibling;
        } else {
          grandparent.second = sibling;
        }
      } else {
        layoutRoot = sibling;
      }
      nextActive = getFirstRecord(sibling);
    } else {
      record.wrapper.remove();
      layoutRoot = null;
    }

    records.splice(recordIndex, 1);
    record.pane.destroy();

    if (activeRecord === record) {
      activeRecord = nextActive;
      for (const item of records) {
        item.wrapper.classList.toggle('terminal-workspace__leaf--active', item === activeRecord);
      }
      if (activeRecord) {
        const cwd = activeRecord.pane.getWorkingDirectory();
        if (cwd) {
          lastWorkingDirectory = cwd;
          options.onWorkingDirectoryChange(cwd);
        }
      }
      notifyStateChange();
      activeRecord?.pane.focus();
    } else if (records.length === 0) {
      activeRecord = null;
      notifyStateChange();
    }

    if (records.length === 0) {
      body.replaceChildren(emptyState);
    }
  }

  function startNewTerminal(cwd: string): Promise<void> {
    const record = createRecord();
    layoutRoot = record;
    body.replaceChildren(record.wrapper);
    setActive(record);
    lastWorkingDirectory = cwd;
    return record.pane.setWorkingDirectory(cwd);
  }

  function splitActiveTerminal(direction: TerminalSplitDirection): void {
    const source = activeRecord;
    if (!source) {
      return;
    }
    const cwd = source.pane.getWorkingDirectory();
    if (!source.pane.isRunning() || !cwd) {
      return;
    }

    const orientation = direction === 'vertical' ? 'horizontal' : 'vertical';
    const next = createRecord();
    const splitContainer = document.createElement('div');
    splitContainer.className = 'terminal-workspace__split';
    source.wrapper.replaceWith(splitContainer);
    const parent = source.parent;
    const layout = createSplitPane({
      container: splitContainer,
      left: source.wrapper,
      right: next.wrapper,
      orientation,
      minLeftWidth: 120,
      minRightWidth: 120,
      ariaLabel: 'Resize terminal panes',
    });
    const split: TerminalSplit = {
      kind: 'split',
      element: splitContainer,
      layout,
      first: source,
      second: next,
      parent,
    };
    source.parent = split;
    next.parent = split;
    if (parent) {
      if (parent.first === source) {
        parent.first = split;
      } else {
        parent.second = split;
      }
    } else {
      layoutRoot = split;
    }
    setActive(next);
    lastWorkingDirectory = cwd;
    void next.pane.setWorkingDirectory(cwd);
  }

  const onTerminalKeyDown = (event: KeyboardEvent): void => {
    const direction = ARROW_DIRECTIONS[event.key];
    const source = activeRecord;
    const target = event.target;
    if (
      !direction ||
      !event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !source?.pane.isRunning() ||
      !(target instanceof Node) ||
      !source.wrapper.contains(target)
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const candidates = records.filter((record) => record !== source);
    const nextIndex = findTerminalInDirection(
      source.wrapper.getBoundingClientRect(),
      candidates.map((record) => record.wrapper.getBoundingClientRect()),
      direction,
    );
    if (nextIndex === null) {
      return;
    }

    const next = candidates[nextIndex];
    setActive(next);
    next.pane.focus();
  };

  const initialRecord = createRecord();
  activeRecord = initialRecord;
  layoutRoot = initialRecord;
  initialRecord.wrapper.classList.add('terminal-workspace__leaf--active');
  body.appendChild(initialRecord.wrapper);

  const onGraphButtonClick = (): void => {
    graphVisible = !graphVisible;
    graphButton.textContent = graphVisible ? 'Hide graph' : 'Show graph';
    graphButton.setAttribute('aria-pressed', String(!graphVisible));
    options.onGraphVisibilityChange(graphVisible);
  };
  const onNewTerminalClick = (): void => {
    if (lastWorkingDirectory) {
      void startNewTerminal(lastWorkingDirectory);
    }
  };

  graphButton.addEventListener('click', onGraphButtonClick);
  newTerminalButton.addEventListener('click', onNewTerminalClick);
  root.addEventListener('keydown', onTerminalKeyDown, true);
  newTerminalButton.disabled = !lastWorkingDirectory;

  return {
    element: root,
    controls,
    isRunning(): boolean {
      return activeRecord?.pane.isRunning() ?? false;
    },
    insertText(text: string): void {
      activeRecord?.pane.insertText(text);
    },
    runCommand(text: string): void {
      activeRecord?.pane.runCommand(text);
    },
    split(direction: TerminalSplitDirection): void {
      splitActiveTerminal(direction);
    },
    runCommandAndWait(text: string): Promise<void> {
      if (!activeRecord) {
        return Promise.reject(new Error('Terminal session is not running.'));
      }
      return activeRecord.pane.runCommandAndWait(text);
    },
    setWorkingDirectory(cwd: string): Promise<void> {
      lastWorkingDirectory = cwd;
      newTerminalButton.disabled = false;
      if (!activeRecord) {
        return startNewTerminal(cwd);
      }
      return activeRecord.pane.setWorkingDirectory(cwd);
    },
    onStateChange(listener: (running: boolean) => void): () => void {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    },
    onCommandEntered(listener: () => void): () => void {
      commandEnteredListeners.add(listener);
      return () => commandEnteredListeners.delete(listener);
    },
    setTheme(theme: ThemeMode): void {
      currentTheme = theme;
      for (const record of records) {
        record.pane.setTheme(theme);
      }
    },
    destroy(): void {
      graphButton.removeEventListener('click', onGraphButtonClick);
      newTerminalButton.removeEventListener('click', onNewTerminalClick);
      root.removeEventListener('keydown', onTerminalKeyDown, true);
      function destroyLayout(node: TerminalNode | null): void {
        if (node?.kind === 'split') {
          node.layout.destroy();
          destroyLayout(node.first);
          destroyLayout(node.second);
        }
      }
      destroyLayout(layoutRoot);
      for (const record of records) {
        record.pane.destroy();
      }
      stateListeners.clear();
      commandEnteredListeners.clear();
      controls.remove();
      root.remove();
    },
  };
}
