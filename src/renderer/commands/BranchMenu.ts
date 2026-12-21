import type { CommandBarOptions, CommandState } from './CommandBar';
import {
  buildCheckoutBranchCommand,
  CLEAN_MERGED_BRANCHES_COMMAND,
  CREATE_BRANCH_COMMAND,
} from './commands';

export function createBranchMenu(
  button: HTMLButtonElement,
  options: Pick<CommandBarOptions, 'onGetBranches' | 'onDeleteBranch' | 'onInsertCommand'>,
  state: CommandState,
  showRepoError: (message: string | null) => void,
) {
  let branchMenuGeneration = 0;

  button.setAttribute('aria-haspopup', 'true');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'command-bar-branches-menu');
  const menu = document.createElement('div');
  menu.id = 'command-bar-branches-menu';
  menu.className = 'command-bar__branches-menu';
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', 'Git branches');
  menu.hidden = true;
  const createBranchOption = document.createElement('button');
  createBranchOption.type = 'button';
  createBranchOption.className = 'command-bar__branch-create';
  createBranchOption.textContent = 'Create new branch';
  createBranchOption.title = CREATE_BRANCH_COMMAND;
  const cleanMergedBranchesOption = document.createElement('button');
  cleanMergedBranchesOption.type = 'button';
  cleanMergedBranchesOption.className = 'command-bar__branch-create';
  cleanMergedBranchesOption.textContent = 'Delete branches merged into main';
  cleanMergedBranchesOption.title = `Insert ${CLEAN_MERGED_BRANCHES_COMMAND}`;
  const separator = document.createElement('div');
  separator.className = 'command-bar__branch-separator';
  const content = document.createElement('div');
  content.className = 'command-bar__branch-list';
  menu.append(
    createBranchOption,
    cleanMergedBranchesOption,
    separator,
    content,
  );

  function close(): void {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    branchMenuGeneration += 1;
  }

  function createBranch(): void {
    close();
    options.onInsertCommand(CREATE_BRANCH_COMMAND);
  }

  function cleanMergedBranches(): void {
    close();
    options.onInsertCommand(CLEAN_MERGED_BRANCHES_COMMAND);
  }

  createBranchOption.addEventListener('click', createBranch);
  cleanMergedBranchesOption.addEventListener('click', cleanMergedBranches);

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
      item.disabled = !state.terminalRunning || !state.currentRepo;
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
          isCurrentBranch || !state.terminalRunning || !state.currentRepo;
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
  ): Promise<void> {
    const confirmed = window.confirm(
      `Delete local branch "${branch}"?\n\nThis does not delete the remote branch. Git will refuse if the branch has unmerged commits.`,
    );
    if (!confirmed) {
      return;
    }

    const repo = state.currentRepo;
    if (!repo || repo.repoPath.toLowerCase() !== repoPath.toLowerCase()) {
      showRepoError('The selected repository changed; branch deletion canceled.');
      return;
    }
    if (repo.branch === branch) {
      showRepoError('Cannot delete the currently checked-out branch.');
      return;
    }

    const generation = state.repoGeneration;
    deleteButton.disabled = true;
    try {
      await options.onDeleteBranch(repoPath, branch);
      if (generation !== state.repoGeneration) {
        return;
      }
      showRepoError(null);
      if (!menu.hidden) {
        await loadBranches(repoPath);
      }
    } catch (error) {
      if (generation !== state.repoGeneration) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      showRepoError(message);
      deleteButton.disabled =
        !state.terminalRunning || !state.currentRepo || state.currentRepo.branch === branch;
    }
  }

  async function loadBranches(repoPath: string): Promise<void> {
    const requestId = ++branchMenuGeneration;
    content.textContent = 'Loading branches…';
    if (!repoPath) {
      content.textContent = 'Select a Git repository first.';
      return;
    }

    try {
      const branches = await options.onGetBranches(repoPath);
      const repo = state.currentRepo;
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
        close();
        options.onInsertCommand(buildCheckoutBranchCommand(branch, isRemote));
      };
      const onDeleteBranch = (
        branch: string,
        deleteButton: HTMLButtonElement,
      ): void => {
        void deleteLocalBranch(branch, repoPath, deleteButton);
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
        state.currentRepo?.repoPath.toLowerCase() !== repoPath.toLowerCase()
      ) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      content.textContent = message;
      showRepoError(message);
    }
  }


  return {
    button,
    menu,
    close,
    open(): void {
      menu.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      void loadBranches(state.currentRepo?.repoPath ?? '');
    },
    destroy(): void {
      close();
      createBranchOption.removeEventListener('click', createBranch);
      cleanMergedBranchesOption.removeEventListener('click', cleanMergedBranches);
      menu.remove();
    },
  };
}
