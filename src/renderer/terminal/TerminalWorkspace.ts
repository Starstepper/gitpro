import { createSplitPane, type SplitPaneInstance } from '../layout/SplitPane';
import type { ThemeMode } from '../theme';
import { createTerminalPane, type TerminalPaneInstance } from './TerminalPane';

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

  const splitGroup = document.createElement('div');
  splitGroup.className = 'command-bar__item command-bar__item--dropdown';

  const splitButton = document.createElement('button');
  splitButton.type = 'button';
  splitButton.className = 'command-bar__btn';
  splitButton.textContent = 'Split ▾';
  splitButton.setAttribute('aria-haspopup', 'true');
  splitButton.setAttribute('aria-expanded', 'false');
  splitButton.title = 'Split the active terminal';

  const splitMenu = document.createElement('div');
  splitMenu.className = 'terminal-workspace__split-menu';
  splitMenu.setAttribute('role', 'group');
  splitMenu.setAttribute('aria-label', 'Split terminal');
  splitMenu.hidden = true;

  const verticalSplitButton = document.createElement('button');
  verticalSplitButton.type = 'button';
  verticalSplitButton.className = 'command-bar__rebase-option';
  verticalSplitButton.textContent = 'Vertical split';
  verticalSplitButton.title = 'Add a terminal beside the active terminal';

  const horizontalSplitButton = document.createElement('button');
  horizontalSplitButton.type = 'button';
  horizontalSplitButton.className = 'command-bar__rebase-option';
  horizontalSplitButton.textContent = 'Horizontal split';
  horizontalSplitButton.title = 'Add a terminal above or below the active terminal';

  splitMenu.append(verticalSplitButton, horizontalSplitButton);
  splitGroup.append(splitButton, splitMenu);
  controls.append(graphButton, splitGroup);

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
    updateSplitButton();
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

  function updateSplitButton(): void {
    splitButton.disabled =
      !activeRecord?.pane.isRunning() || !activeRecord.pane.getWorkingDirectory();
    if (splitButton.disabled) {
      splitMenu.hidden = true;
      splitButton.setAttribute('aria-expanded', 'false');
    }
  }

  function closeSplitMenu(): void {
    splitMenu.hidden = true;
    splitButton.setAttribute('aria-expanded', 'false');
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

  function splitActiveTerminal(orientation: 'horizontal' | 'vertical'): void {
    closeSplitMenu();
    const source = activeRecord;
    if (!source) {
      updateSplitButton();
      return;
    }
    const cwd = source.pane.getWorkingDirectory();
    if (!source.pane.isRunning() || !cwd) {
      updateSplitButton();
      return;
    }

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
  const onSplitButtonClick = (): void => {
    if (splitButton.disabled) {
      return;
    }
    splitMenu.hidden = !splitMenu.hidden;
    splitButton.setAttribute('aria-expanded', String(!splitMenu.hidden));
  };
  const onDocumentClick = (event: MouseEvent): void => {
    if (!splitGroup.contains(event.target as Node)) {
      closeSplitMenu();
    }
  };
  const onVerticalSplitClick = (): void => splitActiveTerminal('horizontal');
  const onHorizontalSplitClick = (): void => splitActiveTerminal('vertical');
  const onNewTerminalClick = (): void => {
    if (lastWorkingDirectory) {
      void startNewTerminal(lastWorkingDirectory);
    }
  };

  graphButton.addEventListener('click', onGraphButtonClick);
  splitButton.addEventListener('click', onSplitButtonClick);
  verticalSplitButton.addEventListener('click', onVerticalSplitClick);
  horizontalSplitButton.addEventListener('click', onHorizontalSplitClick);
  newTerminalButton.addEventListener('click', onNewTerminalClick);
  document.addEventListener('click', onDocumentClick);
  updateSplitButton();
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
      document.removeEventListener('click', onDocumentClick);
      graphButton.removeEventListener('click', onGraphButtonClick);
      splitButton.removeEventListener('click', onSplitButtonClick);
      verticalSplitButton.removeEventListener('click', onVerticalSplitClick);
      horizontalSplitButton.removeEventListener('click', onHorizontalSplitClick);
      newTerminalButton.removeEventListener('click', onNewTerminalClick);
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
