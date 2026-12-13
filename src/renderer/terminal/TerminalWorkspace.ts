import { createSplitPane, type SplitPaneInstance } from '../layout/SplitPane';
import type { ThemeMode } from '../theme';
import { createTerminalPane, type TerminalPaneInstance } from './TerminalPane';

export interface TerminalWorkspaceOptions {
  onWorkingDirectoryChange(cwd: string): void;
  onGraphVisibilityChange(visible: boolean): void;
}

export interface TerminalWorkspaceInstance {
  element: HTMLElement;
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
  pane: TerminalPaneInstance;
  wrapper: HTMLDivElement;
}

export function createTerminalWorkspace(
  options: TerminalWorkspaceOptions,
): TerminalWorkspaceInstance {
  const root = document.createElement('section');
  root.className = 'terminal-workspace';
  root.setAttribute('aria-label', 'Terminal workspace');

  const toolbar = document.createElement('div');
  toolbar.className = 'terminal-workspace__toolbar';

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
  toolbar.append(graphButton, splitGroup);

  const body = document.createElement('div');
  body.className = 'terminal-workspace__body';
  root.append(toolbar, body);

  const records: TerminalRecord[] = [];
  const splitLayouts: SplitPaneInstance[] = [];
  const stateListeners = new Set<(running: boolean) => void>();
  const commandEnteredListeners = new Set<() => void>();
  let activeRecord: TerminalRecord;
  let graphVisible = true;

  function notifyStateChange(): void {
    const running = activeRecord.pane.isRunning();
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
      options.onWorkingDirectoryChange(cwd);
    }
  }

  function createRecord(): TerminalRecord {
    const sessionId = `terminal-${records.length + 1}`;
    let record: TerminalRecord;
    const pane = createTerminalPane({
      sessionId,
      autoStart: false,
      onWorkingDirectoryChange: (cwd) => {
        if (activeRecord === record) {
          options.onWorkingDirectoryChange(cwd);
        }
      },
    });
    const wrapper = document.createElement('div');
    wrapper.className = 'terminal-workspace__leaf';
    wrapper.appendChild(pane.element);
    record = { pane, wrapper };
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

  function splitActiveTerminal(orientation: 'horizontal' | 'vertical'): void {
    closeSplitMenu();
    const source = activeRecord;
    const cwd = source.pane.getWorkingDirectory();
    if (!source.pane.isRunning() || !cwd) {
      updateSplitButton();
      return;
    }

    const next = createRecord();
    const splitContainer = document.createElement('div');
    splitContainer.className = 'terminal-workspace__split';
    source.wrapper.replaceWith(splitContainer);
    splitLayouts.push(
      createSplitPane({
        container: splitContainer,
        left: source.wrapper,
        right: next.wrapper,
        orientation,
        minLeftWidth: 120,
        minRightWidth: 120,
        ariaLabel: 'Resize terminal panes',
      }),
    );
    setActive(next);
    void next.pane.setWorkingDirectory(cwd);
  }

  const initialRecord = createRecord();
  activeRecord = initialRecord;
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

  graphButton.addEventListener('click', onGraphButtonClick);
  splitButton.addEventListener('click', onSplitButtonClick);
  verticalSplitButton.addEventListener('click', onVerticalSplitClick);
  horizontalSplitButton.addEventListener('click', onHorizontalSplitClick);
  document.addEventListener('click', onDocumentClick);
  updateSplitButton();

  return {
    element: root,
    isRunning(): boolean {
      return activeRecord.pane.isRunning();
    },
    insertText(text: string): void {
      activeRecord.pane.insertText(text);
    },
    runCommand(text: string): void {
      activeRecord.pane.runCommand(text);
    },
    runCommandAndWait(text: string): Promise<void> {
      return activeRecord.pane.runCommandAndWait(text);
    },
    setWorkingDirectory(cwd: string): Promise<void> {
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
      for (const layout of splitLayouts) {
        layout.destroy();
      }
      for (const record of records) {
        record.pane.destroy();
      }
      stateListeners.clear();
      commandEnteredListeners.clear();
      root.remove();
    },
  };
}
