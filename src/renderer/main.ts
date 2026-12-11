import './styles.css';
import { createSplitPane } from './layout/SplitPane';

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
const rightPane = createPlaceholderPane('Terminal');

createSplitPane({
  container: app,
  left: leftPane,
  right: rightPane,
  initialRatio: 0.5,
  minLeftWidth: 180,
  minRightWidth: 180,
});
