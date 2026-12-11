import './styles.css';
import { createCommandBar } from './commands/CommandBar';
import { createSplitPane } from './layout/SplitPane';
import { createTerminalPane } from './terminal/TerminalPane';

function createPlaceholderPane(label: string): HTMLElement {
  const pane = document.createElement('section');
  pane.className = 'pane-placeholder';
  pane.setAttribute('aria-label', label);
  pane.textContent = label;
  return pane;
}

const app = document.getElementById('app');
if (!app) {
  throw new Error('Root element #app not found');
}

const leftPane = createPlaceholderPane('Graph');
const terminalPane = createTerminalPane();
const commandBar = createCommandBar({
  isTerminalRunning: () => terminalPane.isRunning(),
  onInsertCommand: (text) => {
    terminalPane.insertText(text);
  },
  onStateChangeSubscribe: (listener) => terminalPane.onStateChange(listener),
  onCommandEnteredSubscribe: (listener) => terminalPane.onCommandEntered(listener),
});

const rightPane = document.createElement('div');
rightPane.className = 'right-pane';
rightPane.append(commandBar.element, terminalPane.element);

createSplitPane({
  container: app,
  left: leftPane,
  right: rightPane,
  initialRatio: 0.5,
  minLeftWidth: 180,
  minRightWidth: 280,
});
