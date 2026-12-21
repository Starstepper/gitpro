import type { GitBranches, RepoState } from '../../shared/ipc';
import {
  buildCheckoutBranchCommand,
  CLEAN_MERGED_BRANCHES_COMMAND,
  COMMANDS,
  CREATE_BRANCH_COMMAND,
  REMOTE_REBASE_COMMAND,
  resolveCommand,
  type CommandDefinition,
} from './commands';

export interface CommandBarOptions {
  isTerminalRunning(): boolean;
  onPickRepo(): void;
  onOpenRecentRepo(repoPath: string): void;
  onRefreshRepo(): void;
  onInsertCommand(text: string): void;
  onGetRemoteBranches(repoPath: string): Promise<string[]>;
  onGetBranches(repoPath: string): Promise<GitBranches>;
  onDeleteBranch(repoPath: string, branch: string): Promise<void>;
  onStateChangeSubscribe(listener: (running: boolean) => void): () => void;
  onCommandEnteredSubscribe(listener: () => void): () => void;
}

export interface CommandBarInstance {
  element: HTMLElement;
  showAbout(): void;
  setRepo(repo: RepoState | null): void;
  setRecentRepos(repositories: RepoState[]): void;
  setRepoError(message: string | null): void;
  destroy(): void;
}

interface CommandBinding {
  command: CommandDefinition;
  button: HTMLButtonElement;
  numberValues: Record<string, number | null>;
}

export function createCommandBar(options: CommandBarOptions): CommandBarInstance {
  const root = document.createElement('div');
  root.className = 'command-bar';

  const repoSection = document.createElement('div');
  repoSection.className = 'command-bar__repo';

  const repoPicker = document.createElement('div');
  repoPicker.className = 'command-bar__item command-bar__item--dropdown';
  const repoPickerButton = document.createElement('button');
  repoPickerButton.type = 'button';
  repoPickerButton.className = 'command-bar__btn';
  repoPickerButton.textContent = 'Repositories ▾';
  repoPickerButton.setAttribute('aria-haspopup', 'true');
  repoPickerButton.setAttribute('aria-expanded', 'false');
  repoPickerButton.setAttribute('aria-controls', 'command-bar-repo-menu');

  const repoMenu = document.createElement('div');
  repoMenu.id = 'command-bar-repo-menu';
  repoMenu.className = 'command-bar__repo-menu';
  repoMenu.setAttribute('role', 'group');
  repoMenu.setAttribute('aria-label', 'Repositories');
  repoMenu.hidden = true;

  const pickRepoOption = document.createElement('button');
  pickRepoOption.type = 'button';
  pickRepoOption.className = 'command-bar__repo-option';
  pickRepoOption.textContent = 'Select Repo…';
  const repoMenuSeparator = document.createElement('div');
  repoMenuSeparator.className = 'command-bar__branch-separator';
  const recentRepoOptions = document.createElement('div');
  recentRepoOptions.className = 'command-bar__repo-list';
  const noRecentRepos = document.createElement('span');
  noRecentRepos.className = 'command-bar__repo-empty';
  noRecentRepos.textContent = 'No recent repositories';
  recentRepoOptions.appendChild(noRecentRepos);
  repoMenu.append(pickRepoOption, repoMenuSeparator, recentRepoOptions);
  repoPicker.append(repoPickerButton, repoMenu);

  const repoStatus = document.createElement('span');
  repoStatus.className = 'command-bar__repo-status';
  repoStatus.textContent = 'No repo selected';

  repoSection.append(repoPicker, repoStatus);

  const buttonsRow = document.createElement('div');
  buttonsRow.className = 'command-bar__buttons';

  const errorBanner = document.createElement('div');
  errorBanner.className = 'command-bar__error';
  errorBanner.hidden = true;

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

  const aboutDialog = document.createElement('dialog');
  aboutDialog.className = 'command-bar__parameter-dialog command-bar__about-dialog';
  const aboutTitle = document.createElement('h2');
  aboutTitle.className = 'command-bar__parameter-title';
  aboutTitle.id = 'command-bar-about-title';
  aboutTitle.textContent = 'About Git Pro';
  aboutDialog.setAttribute('aria-labelledby', aboutTitle.id);

  const buildDate = new Date(__BUILD_DATE__);
  const formattedBuildDate =
    Number.isNaN(buildDate.getTime())
      ? __BUILD_DATE__
      : buildDate.toLocaleString();
  const aboutDetails = document.createElement('dl');
  aboutDetails.className = 'command-bar__about-details';
  for (const [label, value] of [
    ['Version', __APP_VERSION__],
    ['Build date', formattedBuildDate],
    ['Build', __BUILD_TARGET__],
  ]) {
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    detail.textContent = value;
    aboutDetails.append(term, detail);
  }
  const closeAboutButton = document.createElement('button');
  closeAboutButton.type = 'button';
  closeAboutButton.className = 'command-bar__btn';
  closeAboutButton.textContent = 'Close';
  const aboutActions = document.createElement('div');
  aboutActions.className = 'command-bar__parameter-actions';
  aboutActions.appendChild(closeAboutButton);
  aboutDialog.append(aboutTitle, aboutDetails, aboutActions);

  root.append(
    repoSection,
    buttonsRow,
    errorBanner,
    parameterDialog,
    remoteBranchDialog,
    aboutDialog,
  );

  let currentRepo: RepoState | null = null;
  let terminalRunning = options.isTerminalRunning();
  let refreshTimerId: number | null = null;
  let activeBinding: CommandBinding | null = null;
  let isLoadingRemoteBranches = false;
  let branchMenuGeneration = 0;

  const bindings: CommandBinding[] = [];
  const cleanupListeners: Array<() => void> = [];
  const parameterInputs = new Map<string, HTMLInputElement>();
  const dropdownMenus: Array<{ button: HTMLButtonElement; menu: HTMLDivElement }> = [];
  dropdownMenus.push({ button: repoPickerButton, menu: repoMenu });

  for (const command of COMMANDS) {
    const group = document.createElement('div');
    group.className = 'command-bar__item';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = command.dangerous
      ? 'command-bar__btn command-bar__btn--danger'
      : 'command-bar__btn';
    const isRebaseDropdown = command.id === 'interactive-rebase';
    const isBranchesDropdown = command.id === 'branches';
    const hasDropdown = isRebaseDropdown || isBranchesDropdown;
    button.textContent = hasDropdown
      ? `${isBranchesDropdown ? 'Branches' : 'Rebase'} ▾`
      : command.label;

    let rebaseMenu: HTMLDivElement | null = null;
    let interactiveRebaseOption: HTMLButtonElement | null = null;
    let remoteRebaseOption: HTMLButtonElement | null = null;
    let branchesMenu: HTMLDivElement | null = null;
    let branchesMenuList: HTMLDivElement | null = null;
    let createBranchOption: HTMLButtonElement | null = null;
    let cleanMergedBranchesOption: HTMLButtonElement | null = null;
    if (isRebaseDropdown) {
      button.setAttribute('aria-haspopup', 'true');
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', 'command-bar-rebase-menu');
      rebaseMenu = document.createElement('div');
      rebaseMenu.id = 'command-bar-rebase-menu';
      rebaseMenu.className = 'command-bar__rebase-menu';
      rebaseMenu.setAttribute('role', 'group');
      rebaseMenu.setAttribute('aria-label', 'Rebase options');
      rebaseMenu.hidden = true;
      dropdownMenus.push({ button, menu: rebaseMenu });

      interactiveRebaseOption = document.createElement('button');
      interactiveRebaseOption.type = 'button';
      interactiveRebaseOption.className = 'command-bar__rebase-option';
      interactiveRebaseOption.textContent = 'Interactive rebase';
      remoteRebaseOption = document.createElement('button');
      remoteRebaseOption.type = 'button';
      remoteRebaseOption.className = 'command-bar__rebase-option';
      remoteRebaseOption.textContent = 'Rebase onto remote';
      remoteRebaseOption.title = 'Choose a remote branch. Run git fetch first to update the list.';
      rebaseMenu.append(interactiveRebaseOption, remoteRebaseOption);
      group.classList.add('command-bar__item--dropdown');
    }
    if (isBranchesDropdown) {
      button.setAttribute('aria-haspopup', 'true');
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', 'command-bar-branches-menu');
      branchesMenu = document.createElement('div');
      branchesMenu.id = 'command-bar-branches-menu';
      branchesMenu.className = 'command-bar__branches-menu';
      branchesMenu.setAttribute('role', 'group');
      branchesMenu.setAttribute('aria-label', 'Git branches');
      branchesMenu.hidden = true;
      dropdownMenus.push({ button, menu: branchesMenu });

      createBranchOption = document.createElement('button');
      createBranchOption.type = 'button';
      createBranchOption.className = 'command-bar__branch-create';
      createBranchOption.textContent = 'Create new branch';
      createBranchOption.title = CREATE_BRANCH_COMMAND;
      cleanMergedBranchesOption = document.createElement('button');
      cleanMergedBranchesOption.type = 'button';
      cleanMergedBranchesOption.className = 'command-bar__branch-create';
      cleanMergedBranchesOption.textContent = 'Delete branches merged into main';
      cleanMergedBranchesOption.title = `Insert ${CLEAN_MERGED_BRANCHES_COMMAND}`;
      const separator = document.createElement('div');
      separator.className = 'command-bar__branch-separator';
      branchesMenuList = document.createElement('div');
      branchesMenuList.className = 'command-bar__branch-list';
      branchesMenu.append(
        createBranchOption,
        cleanMergedBranchesOption,
        separator,
        branchesMenuList,
      );
      group.classList.add('command-bar__item--dropdown');
    }

    const numberValues: Record<string, number | null> = {};
    for (const param of command.params) {
      if (param.kind === 'number') {
        numberValues[param.name] = param.defaultValue;
      }
    }

    const binding: CommandBinding = {
      command,
      button,
      numberValues,
    };
    bindings.push(binding);

    group.appendChild(button);
    if (rebaseMenu) {
      group.appendChild(rebaseMenu);
    }
    if (branchesMenu) {
      group.appendChild(branchesMenu);
    }

    const onClick = (): void => {
      if (rebaseMenu) {
        closeOtherDropdowns(rebaseMenu);
        rebaseMenu.hidden = !rebaseMenu.hidden;
        button.setAttribute('aria-expanded', String(!rebaseMenu.hidden));
        return;
      }
      if (branchesMenu && branchesMenuList) {
        closeOtherDropdowns(branchesMenu);
        branchesMenu.hidden = !branchesMenu.hidden;
        button.setAttribute('aria-expanded', String(!branchesMenu.hidden));
        if (!branchesMenu.hidden) {
          void loadBranches(
            branchesMenuList,
            branchesMenu,
            currentRepo?.repoPath ?? '',
            button,
          );
        } else {
          branchMenuGeneration += 1;
        }
        return;
      }
      if (command.params.some((param) => param.kind === 'number')) {
        openParameterDialog(binding);
        return;
      }
      dispatchCommand(binding, numberValues);
    };

    button.addEventListener('click', onClick);
    cleanupListeners.push(() => {
      button.removeEventListener('click', onClick);
    });

    if (interactiveRebaseOption && rebaseMenu) {
      const onInteractiveRebase = (): void => {
        rebaseMenu!.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        openParameterDialog(binding);
      };
      interactiveRebaseOption.addEventListener('click', onInteractiveRebase);
      cleanupListeners.push(() => {
        interactiveRebaseOption?.removeEventListener('click', onInteractiveRebase);
      });
    }
    if (remoteRebaseOption && rebaseMenu) {
      const onRemoteRebase = (): void => {
        rebaseMenu!.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        void loadRemoteBranches();
      };
      remoteRebaseOption.addEventListener('click', onRemoteRebase);
      cleanupListeners.push(() => {
        remoteRebaseOption?.removeEventListener('click', onRemoteRebase);
      });
    }
    if (createBranchOption && branchesMenu && branchesMenuList) {
      const onCreateBranch = (): void => {
        branchesMenu!.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        branchMenuGeneration += 1;
        options.onInsertCommand(CREATE_BRANCH_COMMAND);
      };
      createBranchOption.addEventListener('click', onCreateBranch);
      cleanupListeners.push(() => {
        createBranchOption?.removeEventListener('click', onCreateBranch);
      });
    }
    if (cleanMergedBranchesOption && branchesMenu) {
      const onCleanMergedBranches = (): void => {
        branchesMenu!.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        branchMenuGeneration += 1;
        options.onInsertCommand(CLEAN_MERGED_BRANCHES_COMMAND);
      };
      cleanMergedBranchesOption.addEventListener('click', onCleanMergedBranches);
      cleanupListeners.push(() => {
        cleanMergedBranchesOption?.removeEventListener('click', onCleanMergedBranches);
      });
    }

    buttonsRow.appendChild(group);
  }

  function closeOtherDropdowns(activeMenu: HTMLElement): void {
    for (const menuInstance of dropdownMenus) {
      if (menuInstance.menu !== activeMenu) {
        menuInstance.menu.hidden = true;
        menuInstance.button.setAttribute('aria-expanded', 'false');
        if (menuInstance.menu.classList.contains('command-bar__branches-menu')) {
          branchMenuGeneration += 1;
        }
      }
    }
  }

  function closeDropdownMenus(): void {
    for (const menuInstance of dropdownMenus) {
      menuInstance.menu.hidden = true;
      menuInstance.button.setAttribute('aria-expanded', 'false');
    }
    branchMenuGeneration += 1;
  }

  function dispatchCommand(
    binding: CommandBinding,
    numberValues: Readonly<Record<string, number | null>>,
  ): void {
    const resolution = resolveCommand(binding.command, {
      terminalRunning,
      repo: currentRepo,
      numberValues,
    });
    if (!resolution.enabled) {
      return;
    }
    options.onInsertCommand(resolution.text);
  }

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
    const repoPath = currentRepo?.repoPath;
    if (!repoPath || !terminalRunning || isLoadingRemoteBranches) {
      return;
    }

    isLoadingRemoteBranches = true;
    showRepoError(null);
    updateButtons();
    try {
      const branches = await options.onGetRemoteBranches(repoPath);
      if (!terminalRunning || currentRepo?.repoPath.toLowerCase() !== repoPath.toLowerCase()) {
        return;
      }
      if (branches.length === 0) {
        showRepoError('No remote branches found. Run git fetch, then reopen Rebase onto remote.');
        return;
      }
      openRemoteBranchDialog(branches);
    } catch (error) {
      showRepoError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      isLoadingRemoteBranches = false;
      updateButtons();
    }
  }

  function appendBranchSection(
    container: HTMLElement,
    title: string,
    branches: string[],
    isRemote: boolean,
    currentBranch: string | null,
    onSelectBranch: (branch: string, isRemote: boolean) => void,
    onDeleteBranch: (branch: string, deleteButton: HTMLButtonElement) => void,
  ): void {
    const section = document.createElement('section');
    section.className = 'command-bar__branch-section';
    const heading = document.createElement('h3');
    heading.className = 'command-bar__branch-heading';
    heading.textContent = title;
    section.appendChild(heading);

    if (branches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'command-bar__branch-empty';
      empty.textContent = `No ${title.toLowerCase()} branches`;
      section.appendChild(empty);
      container.appendChild(section);
      return;
    }

    const orderedBranches = [...branches].sort((a, b) => a.localeCompare(b));
    if (!isRemote && currentBranch) {
      const currentIndex = orderedBranches.indexOf(currentBranch);
      if (currentIndex > 0) {
        orderedBranches.splice(currentIndex, 1);
        orderedBranches.unshift(currentBranch);
      }
    }

    for (const branch of orderedBranches) {
      const isCurrentBranch = !isRemote && branch === currentBranch;
      const displayedBranch = isRemote ? branch.slice(branch.indexOf('/') + 1) : branch;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = isRemote
        ? 'command-bar__branch-item command-bar__branch-item--remote'
        : 'command-bar__branch-item';
      if (isCurrentBranch) {
        item.classList.add('command-bar__branch-item--current');
        item.textContent = `✓ ${displayedBranch}`;
        item.setAttribute('aria-current', 'true');
      } else {
        item.textContent = displayedBranch;
      }
      const command = buildCheckoutBranchCommand(branch, isRemote);
      const commandTitle = `Insert ${command} into the terminal`;
      item.title = isRemote
        ? `Remote branch ${branch}. ${commandTitle}`
        : isCurrentBranch
          ? `Current branch. ${commandTitle}`
          : commandTitle;
      item.disabled = !terminalRunning || !currentRepo;
      item.addEventListener('click', () => onSelectBranch(branch, isRemote));
      if (isRemote) {
        section.appendChild(item);
      } else {
        const row = document.createElement('div');
        row.className = 'command-bar__branch-row';
        row.appendChild(item);

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'command-bar__branch-delete';
        deleteButton.textContent = 'Delete';
        deleteButton.setAttribute('aria-label', `Delete local branch ${branch}`);
        deleteButton.disabled =
          isCurrentBranch || !terminalRunning || !currentRepo;
        deleteButton.title = isCurrentBranch
          ? 'Cannot delete the checked-out branch'
          : `Delete local branch ${branch}`;
        deleteButton.addEventListener('click', () => {
          onDeleteBranch(branch, deleteButton);
        });
        row.appendChild(deleteButton);
        section.appendChild(row);
      }
    }

    container.appendChild(section);
  }

  async function deleteLocalBranch(
    branch: string,
    repoPath: string,
    deleteButton: HTMLButtonElement,
    content: HTMLElement,
    menu: HTMLElement,
    menuButton: HTMLButtonElement,
  ): Promise<void> {
    const confirmed = window.confirm(
      `Delete local branch "${branch}"?\n\nThis does not delete the remote branch. Git will refuse if the branch has unmerged commits.`,
    );
    if (!confirmed) {
      return;
    }

    const repo = currentRepo;
    if (!repo || repo.repoPath.toLowerCase() !== repoPath.toLowerCase()) {
      showRepoError('The selected repository changed; branch deletion canceled.');
      return;
    }
    if (repo.branch === branch) {
      showRepoError('Cannot delete the currently checked-out branch.');
      return;
    }

    deleteButton.disabled = true;
    try {
      await options.onDeleteBranch(repoPath, branch);
      showRepoError(null);
      if (
        !menu.hidden &&
        currentRepo?.repoPath.toLowerCase() === repoPath.toLowerCase()
      ) {
        await loadBranches(content, menu, repoPath, menuButton);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      showRepoError(message);
      deleteButton.disabled =
        !terminalRunning || !currentRepo || currentRepo.branch === branch;
    }
  }

  async function loadBranches(
    content: HTMLElement,
    menu: HTMLElement,
    repoPath: string,
    button: HTMLButtonElement,
  ): Promise<void> {
    const requestId = ++branchMenuGeneration;
    content.textContent = 'Loading branches…';
    if (!repoPath) {
      content.textContent = 'Select a Git repository first.';
      return;
    }

    try {
      const branches = await options.onGetBranches(repoPath);
      const repo = currentRepo;
      if (
        requestId !== branchMenuGeneration ||
        menu.hidden ||
        !repo ||
        repo.repoPath.toLowerCase() !== repoPath.toLowerCase()
      ) {
        return;
      }
      content.replaceChildren();
      const onSelectBranch = (branch: string, isRemote: boolean): void => {
        menu.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        branchMenuGeneration += 1;
        options.onInsertCommand(buildCheckoutBranchCommand(branch, isRemote));
      };
      const onDeleteBranch = (
        branch: string,
        deleteButton: HTMLButtonElement,
      ): void => {
        void deleteLocalBranch(
          branch,
          repoPath,
          deleteButton,
          content,
          menu,
          button,
        );
      };
      appendBranchSection(
        content,
        'Local',
        branches.local,
        false,
        repo.branch,
        onSelectBranch,
        onDeleteBranch,
      );
      appendBranchSection(
        content,
        'Remote',
        branches.remote,
        true,
        repo.branch,
        onSelectBranch,
        onDeleteBranch,
      );
    } catch (error) {
      if (
        requestId !== branchMenuGeneration ||
        menu.hidden ||
        currentRepo?.repoPath.toLowerCase() !== repoPath.toLowerCase()
      ) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      content.textContent = message;
      showRepoError(message);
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
      terminalRunning,
      repo: currentRepo,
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
      terminalRunning,
      repo: currentRepo,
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

  function updateRepoDisplay(): void {
    if (!currentRepo) {
      repoStatus.textContent = 'No repo selected';
      repoStatus.removeAttribute('title');
      repoStatus.classList.remove('command-bar__repo-status--detached');
      return;
    }

    let branchLabel: string;
    if (currentRepo.isDetachedHead) {
      branchLabel = 'detached HEAD';
      repoStatus.classList.add('command-bar__repo-status--detached');
    } else if (currentRepo.isEmptyRepo && currentRepo.branch) {
      branchLabel = `${currentRepo.branch} · empty`;
      repoStatus.classList.remove('command-bar__repo-status--detached');
    } else {
      branchLabel = currentRepo.branch ?? 'unknown';
      repoStatus.classList.remove('command-bar__repo-status--detached');
    }

    repoStatus.textContent = `${currentRepo.repoName} (${branchLabel})`;
    repoStatus.title = currentRepo.repoPath;
  }

  function updateButtons(): void {
    if (!terminalRunning || !currentRepo) {
      closeDropdownMenus();
    }
    for (const binding of bindings) {
      const resolution = resolveCommand(binding.command, {
        terminalRunning,
        repo: currentRepo,
        numberValues: binding.numberValues,
      });
      const loading = binding.command.id === 'interactive-rebase' && isLoadingRemoteBranches;
      binding.button.disabled = !resolution.enabled || loading;
      binding.button.title =
        binding.command.id === 'interactive-rebase'
          ? loading
            ? 'Loading remote branches…'
            : 'Choose interactive or remote rebase'
          : binding.command.id === 'branches'
            ? 'Show local and remote branches'
            : resolution.tooltip;
    }
  }

  function showRepoError(message: string | null): void {
    if (!message) {
      errorBanner.hidden = true;
      errorBanner.textContent = '';
      return;
    }
    errorBanner.hidden = false;
    errorBanner.textContent = message;
  }

  const closeRepoMenu = (): void => {
    repoMenu.hidden = true;
    repoPickerButton.setAttribute('aria-expanded', 'false');
  };

  const onRepoPickerClick = (): void => {
    closeOtherDropdowns(repoMenu);
    repoMenu.hidden = !repoMenu.hidden;
    repoPickerButton.setAttribute('aria-expanded', String(!repoMenu.hidden));
  };

  const onPickRepo = (): void => {
    closeRepoMenu();
    options.onPickRepo();
  };

  const onCloseAboutClick = (): void => {
    aboutDialog.close();
  };

  const onDocumentClick = (event: MouseEvent): void => {
    if (!(event.target instanceof Node)) {
      return;
    }
    for (const menuInstance of dropdownMenus) {
      if (
        !menuInstance.button.contains(event.target) &&
        !menuInstance.menu.contains(event.target)
      ) {
        menuInstance.menu.hidden = true;
        menuInstance.button.setAttribute('aria-expanded', 'false');
        if (menuInstance.menu.classList.contains('command-bar__branches-menu')) {
          branchMenuGeneration += 1;
        }
      }
    }
  };

  repoPickerButton.addEventListener('click', onRepoPickerClick);
  pickRepoOption.addEventListener('click', onPickRepo);
  closeAboutButton.addEventListener('click', onCloseAboutClick);
  document.addEventListener('click', onDocumentClick);
  cleanupListeners.push(() => {
    repoPickerButton.removeEventListener('click', onRepoPickerClick);
    pickRepoOption.removeEventListener('click', onPickRepo);
    closeAboutButton.removeEventListener('click', onCloseAboutClick);
    document.removeEventListener('click', onDocumentClick);
  });

  const unsubRunning = options.onStateChangeSubscribe((running) => {
    terminalRunning = running;
    updateButtons();
  });
  cleanupListeners.push(unsubRunning);

  const unsubEnter = options.onCommandEnteredSubscribe(() => {
    if (!currentRepo) {
      return;
    }
    if (refreshTimerId !== null) {
      window.clearTimeout(refreshTimerId);
    }
    refreshTimerId = window.setTimeout(() => {
      refreshTimerId = null;
      options.onRefreshRepo();
    }, 300);
  });
  cleanupListeners.push(unsubEnter);

  const onWindowFocus = (): void => {
    if (currentRepo) {
      options.onRefreshRepo();
    }
  };
  window.addEventListener('focus', onWindowFocus);
  cleanupListeners.push(() => {
    window.removeEventListener('focus', onWindowFocus);
  });

  updateRepoDisplay();
  updateButtons();

  return {
    element: root,
    showAbout(): void {
      if (!aboutDialog.open) {
        aboutDialog.showModal();
        closeAboutButton.focus();
      }
    },
    setRepo(repo: RepoState | null): void {
      const repoContextChanged =
        currentRepo?.repoPath.toLowerCase() !== repo?.repoPath.toLowerCase() ||
        currentRepo?.branch !== repo?.branch;
      currentRepo = repo;
      if (repoContextChanged) {
        closeDropdownMenus();
        remoteBranchDialog.close();
        parameterDialog.close();
      }
      showRepoError(null);
      updateRepoDisplay();
      updateButtons();
    },
    setRecentRepos(repositories: RepoState[]): void {
      recentRepoOptions.replaceChildren();
      if (repositories.length === 0) {
        recentRepoOptions.appendChild(noRecentRepos);
        return;
      }

      for (const repo of repositories) {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'command-bar__repo-option';
        const branch = repo.isDetachedHead ? 'detached HEAD' : repo.branch ?? 'unknown';
        option.textContent = `${repo.repoName} (${branch})`;
        option.title = repo.repoPath;
        option.addEventListener('click', () => {
          closeRepoMenu();
          options.onOpenRecentRepo(repo.repoPath);
        });
        recentRepoOptions.appendChild(option);
      }
    },
    setRepoError(message: string | null): void {
      showRepoError(message);
    },
    destroy(): void {
      if (refreshTimerId !== null) {
        window.clearTimeout(refreshTimerId);
      }
      for (const cleanup of cleanupListeners) {
        cleanup();
      }
      root.remove();
    },
  };
}
