import type { CommandBarOptions, CommandBinding, CommandState } from './CommandBar';
import { REMOTE_REBASE_COMMAND, resolveCommand } from './commands';

export function createRebaseDialog(
  options: Pick<CommandBarOptions, 'onInsertCommand' | 'onGetRemoteBranches'>,
  state: CommandState,
  showRepoError: (message: string | null) => void,
  updateButtons: () => void,
) {
  const parameterDialog = document.createElement('dialog');
  parameterDialog.className = 'command-bar__parameter-dialog';
  const parameterTitle = document.createElement('h2');
  parameterTitle.className = 'command-bar__parameter-title';
  const parameterForm = document.createElement('form');
  parameterForm.className = 'command-bar__parameter-form';
  const parameterFields = document.createElement('div');
  parameterFields.className = 'command-bar__parameter-fields';
  const parameterError = document.createElement('p');
  parameterError.className = 'command-bar__error';
  parameterError.hidden = true;
  const parameterActions = document.createElement('div');
  parameterActions.className = 'command-bar__parameter-actions';
  const cancelParameterButton = document.createElement('button');
  cancelParameterButton.type = 'button';
  cancelParameterButton.className = 'command-bar__btn';
  cancelParameterButton.textContent = 'Cancel';
  const applyParameterButton = document.createElement('button');
  applyParameterButton.type = 'submit';
  applyParameterButton.className = 'command-bar__btn';
  applyParameterButton.textContent = 'Insert command';
  parameterActions.append(cancelParameterButton, applyParameterButton);
  parameterForm.append(parameterFields, parameterError, parameterActions);
  parameterDialog.setAttribute('aria-labelledby', 'command-bar-parameter-title');
  parameterTitle.id = 'command-bar-parameter-title';
  parameterDialog.append(parameterTitle, parameterForm);

  const remoteBranchDialog = document.createElement('dialog');
  remoteBranchDialog.className = 'command-bar__parameter-dialog';
  const remoteBranchTitle = document.createElement('h2');
  remoteBranchTitle.className = 'command-bar__parameter-title';
  remoteBranchTitle.textContent = 'Rebase onto remote branch';
  const remoteBranchForm = document.createElement('form');
  remoteBranchForm.className = 'command-bar__parameter-form';
  const remoteBranchLabel = document.createElement('label');
  remoteBranchLabel.className = 'command-bar__parameter-label';
  remoteBranchLabel.textContent = 'Remote branch';
  const remoteBranchSelect = document.createElement('select');
  remoteBranchSelect.className = 'command-bar__recent-repos';
  remoteBranchSelect.required = true;
  remoteBranchLabel.appendChild(remoteBranchSelect);
  const remoteBranchError = document.createElement('p');
  remoteBranchError.className = 'command-bar__error';
  remoteBranchError.hidden = true;
  const remoteBranchActions = document.createElement('div');
  remoteBranchActions.className = 'command-bar__parameter-actions';
  const cancelRemoteBranchButton = document.createElement('button');
  cancelRemoteBranchButton.type = 'button';
  cancelRemoteBranchButton.className = 'command-bar__btn';
  cancelRemoteBranchButton.textContent = 'Cancel';
  const insertRemoteRebaseButton = document.createElement('button');
  insertRemoteRebaseButton.type = 'submit';
  insertRemoteRebaseButton.className = 'command-bar__btn';
  insertRemoteRebaseButton.textContent = 'Insert command';
  remoteBranchActions.append(cancelRemoteBranchButton, insertRemoteRebaseButton);
  remoteBranchForm.append(remoteBranchLabel, remoteBranchError, remoteBranchActions);
  remoteBranchDialog.setAttribute('aria-labelledby', 'command-bar-remote-branch-title');
  remoteBranchTitle.id = 'command-bar-remote-branch-title';
  remoteBranchDialog.append(remoteBranchTitle, remoteBranchForm);

  let activeBinding: CommandBinding | null = null;
  let isLoadingRemoteBranches = false;
  const cleanupListeners: Array<() => void> = [];
  const parameterInputs = new Map<string, HTMLInputElement>();

  function openParameterDialog(binding: CommandBinding): void {
    activeBinding = binding;
    parameterTitle.textContent = binding.command.label;
    parameterFields.replaceChildren();
    parameterInputs.clear();
    parameterError.hidden = true;

    for (const param of binding.command.params) {
      if (param.kind !== 'number') {
        continue;
      }

      const label = document.createElement('label');
      label.className = 'command-bar__parameter-label';
      label.textContent = param.ariaLabel;

      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'command-bar__number-input';
      input.min = String(param.min);
      input.step = '1';
      input.required = true;
      input.value = String(binding.numberValues[param.name] ?? param.defaultValue);
      label.appendChild(input);
      parameterFields.appendChild(label);
      parameterInputs.set(param.name, input);
    }

    parameterDialog.showModal();
    parameterInputs.values().next().value?.focus();
  }

  function openRemoteBranchDialog(branches: string[]): void {
    remoteBranchSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a remote branch…';
    placeholder.disabled = true;
    placeholder.selected = true;
    remoteBranchSelect.appendChild(placeholder);

    for (const branch of branches) {
      const option = document.createElement('option');
      option.value = branch;
      option.textContent = branch;
      remoteBranchSelect.appendChild(option);
    }

    remoteBranchError.hidden = true;
    remoteBranchDialog.showModal();
    remoteBranchSelect.focus();
  }

  async function loadRemoteBranches(): Promise<void> {
    const repoPath = state.currentRepo?.repoPath;
    if (!repoPath || !state.terminalRunning || isLoadingRemoteBranches) {
      return;
    }

    const generation = state.repoGeneration;
    isLoadingRemoteBranches = true;
    showRepoError(null);
    updateButtons();
    try {
      const branches = await options.onGetRemoteBranches(repoPath);
      if (!state.terminalRunning || generation !== state.repoGeneration) {
        return;
      }
      if (branches.length === 0) {
        showRepoError('No remote branches found. Run git fetch, then reopen Rebase onto remote.');
        return;
      }
      openRemoteBranchDialog(branches);
    } catch (error) {
      if (generation === state.repoGeneration) {
        showRepoError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (generation === state.repoGeneration) {
        isLoadingRemoteBranches = false;
        updateButtons();
      }
    }
  }

  const onParameterSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    const binding = activeBinding;
    if (!binding) {
      return;
    }

    const numberValues = { ...binding.numberValues };
    for (const [name, input] of parameterInputs) {
      numberValues[name] = input.valueAsNumber;
    }

    const resolution = resolveCommand(binding.command, {
      terminalRunning: state.terminalRunning,
      repo: state.currentRepo,
      numberValues,
    });
    if (!resolution.enabled) {
      parameterError.hidden = false;
      parameterError.textContent = resolution.reason;
      return;
    }

    binding.numberValues = numberValues;
    activeBinding = null;
    parameterDialog.close();
    options.onInsertCommand(resolution.text);
  };

  const onCancelParameterClick = (): void => {
    parameterDialog.close();
  };

  const onParameterDialogClose = (): void => {
    const button = activeBinding?.button;
    activeBinding = null;
    parameterError.hidden = true;
    button?.focus();
  };

  parameterForm.addEventListener('submit', onParameterSubmit);
  cancelParameterButton.addEventListener('click', onCancelParameterClick);
  parameterDialog.addEventListener('close', onParameterDialogClose);
  cleanupListeners.push(() => {
    parameterForm.removeEventListener('submit', onParameterSubmit);
    cancelParameterButton.removeEventListener('click', onCancelParameterClick);
    parameterDialog.removeEventListener('close', onParameterDialogClose);
  });

  const onRemoteBranchSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    const branch = remoteBranchSelect.value;
    const resolution = resolveCommand(REMOTE_REBASE_COMMAND, {
      terminalRunning: state.terminalRunning,
      repo: state.currentRepo,
      numberValues: {},
      branchValues: { branch },
    });
    if (!resolution.enabled) {
      remoteBranchError.hidden = false;
      remoteBranchError.textContent = resolution.reason;
      return;
    }

    remoteBranchDialog.close();
    options.onInsertCommand(resolution.text);
  };

  const onCancelRemoteBranchClick = (): void => {
    remoteBranchDialog.close();
  };

  remoteBranchForm.addEventListener('submit', onRemoteBranchSubmit);
  cancelRemoteBranchButton.addEventListener('click', onCancelRemoteBranchClick);
  cleanupListeners.push(() => {
    remoteBranchForm.removeEventListener('submit', onRemoteBranchSubmit);
    cancelRemoteBranchButton.removeEventListener('click', onCancelRemoteBranchClick);
  });

  function createMenu(binding: CommandBinding) {
    const { button } = binding;
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'command-bar-rebase-menu');
    const rebaseMenu = document.createElement('div');
    rebaseMenu.id = 'command-bar-rebase-menu';
    rebaseMenu.className = 'command-bar__rebase-menu';
    rebaseMenu.setAttribute('role', 'group');
    rebaseMenu.setAttribute('aria-label', 'Rebase options');
    rebaseMenu.hidden = true;
    const interactiveRebaseOption = document.createElement('button');
    interactiveRebaseOption.type = 'button';
    interactiveRebaseOption.className = 'command-bar__rebase-option';
    interactiveRebaseOption.textContent = 'Interactive rebase';
    const remoteRebaseOption = document.createElement('button');
    remoteRebaseOption.type = 'button';
    remoteRebaseOption.className = 'command-bar__rebase-option';
    remoteRebaseOption.textContent = 'Rebase onto remote';
    remoteRebaseOption.title = 'Choose a remote branch. Run git fetch first to update the list.';
    rebaseMenu.append(interactiveRebaseOption, remoteRebaseOption);

    function close(): void {
      rebaseMenu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    }

    function interactive(): void {
      close();
      openParameterDialog(binding);
    }

    function remote(): void {
      close();
      void loadRemoteBranches();
    }

    interactiveRebaseOption.addEventListener('click', interactive);
    remoteRebaseOption.addEventListener('click', remote);
    return {
      button,
      menu: rebaseMenu,
      close,
      open(): void {
        rebaseMenu.hidden = false;
        button.setAttribute('aria-expanded', 'true');
      },
      destroy(): void {
        interactiveRebaseOption.removeEventListener('click', interactive);
        remoteRebaseOption.removeEventListener('click', remote);
        rebaseMenu.remove();
      },
    };
  }

  return {
    parameterDialog,
    remoteBranchDialog,
    createMenu,
    openParameterDialog,
    get loading() { return isLoadingRemoteBranches; },
    reset(): void {
      isLoadingRemoteBranches = false;
      remoteBranchDialog.close();
      parameterDialog.close();
    },
    destroy(): void {
      for (const cleanup of cleanupListeners) {
        cleanup();
      }
      parameterDialog.remove();
      remoteBranchDialog.remove();
    },
  };
}
