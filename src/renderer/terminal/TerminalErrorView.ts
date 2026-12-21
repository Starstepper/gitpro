export function createTerminalErrorView(xtermHost: HTMLElement, startSession: () => Promise<void>) {
  let destroyed = false;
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

  const onFormSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    const enteredPath = pathInput.value.trim();
    if (!enteredPath) {
      formFeedback.hidden = false;
      formFeedback.textContent = 'Please enter a path to bash.exe.';
      return;
    }

    void window.electronAPI.terminal.setShellPath(enteredPath).then((res) => {
      if (destroyed) return;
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
      if (destroyed) return;
      pathInput.value = '';
      formFeedback.hidden = true;
      void startSession();
    });
  };

  form.addEventListener('submit', onFormSubmit);
  autoButton.addEventListener('click', onAutoDetectClick);

  return {
    element: errorPanel,
    showError,
    showTerminal,
    destroy(): void {
      destroyed = true;
      form.removeEventListener('submit', onFormSubmit);
      autoButton.removeEventListener('click', onAutoDetectClick);
      errorPanel.remove();
    },
  };
}
