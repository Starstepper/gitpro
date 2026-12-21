import type { RepoState } from '../../shared/ipc';
import type { CommandBarOptions } from './CommandBar';

export function createRepositoryMenu(
  options: Pick<CommandBarOptions, 'onPickRepo' | 'onOpenRecentRepo'>,
  closeOtherDropdowns: (menu: HTMLElement) => void,
) {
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

  function updateRepoDisplay(currentRepo: RepoState | null): void {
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

  repoPickerButton.addEventListener('click', onRepoPickerClick);
  pickRepoOption.addEventListener('click', onPickRepo);

  return {
    element: repoSection,
    button: repoPickerButton,
    menu: repoMenu,
    close: closeRepoMenu,
    setRepo: updateRepoDisplay,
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
    destroy(): void {
      repoPickerButton.removeEventListener('click', onRepoPickerClick);
      pickRepoOption.removeEventListener('click', onPickRepo);
      repoSection.remove();
    },
  };
}
