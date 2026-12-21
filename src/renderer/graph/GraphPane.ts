import type { Commit, RepoState } from '../../shared/ipc';
import type { GraphLayout } from './GraphLayout';
import { layoutGraph } from './GraphLayout';
import type { ThemeMode } from '../theme';
import { createCommitHistory } from './commitHistory';
import { createBranchBar } from './BranchBar';
import { createCommitRow } from './CommitRow';
import { renderGraphSvg } from './renderGraphSvg';
import { ROW_HEIGHT_PX, visibleRange } from './visibleRange';

const SCROLL_LOAD_THRESHOLD_PX = 200;
const MIN_COMMIT_WIDTH_PX = 250;

export interface GraphPaneInstance {
  element: HTMLElement;
  getTheme(): ThemeMode;
  onThemeChange(listener: (theme: ThemeMode) => void): () => void;
  setRepo(repo: RepoState | null): void;
  refresh(): void;
  destroy(): void;
}

export function createGraphPane(): GraphPaneInstance {
  const savedTheme = localStorage.getItem('git-graph-terminal-theme');
  let theme: ThemeMode = savedTheme === 'light' ? 'light' : 'dark';
  const themeListeners = new Set<(nextTheme: ThemeMode) => void>();

  const root = document.createElement('section');
  root.className = 'graph-pane';
  root.setAttribute('aria-label', 'Graph');
  document.documentElement.dataset['theme'] = theme;

  const header = document.createElement('header');
  header.className = 'graph-pane__header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'graph-pane__title-wrap';

  const title = document.createElement('span');
  title.className = 'graph-pane__title';
  title.textContent = 'Graph';

  const subtitle = document.createElement('span');
  subtitle.className = 'graph-pane__subtitle';

  titleWrap.append(title, subtitle);

  const refreshButton = document.createElement('button');
  refreshButton.type = 'button';
  refreshButton.className = 'graph-pane__btn';
  refreshButton.textContent = 'Refresh';
  refreshButton.hidden = true;

  const headerActions = document.createElement('div');
  headerActions.className = 'graph-pane__header-actions';

  const themeButton = document.createElement('button');
  themeButton.type = 'button';
  themeButton.className = 'graph-pane__btn';

  headerActions.append(themeButton, refreshButton);
  header.append(titleWrap, headerActions);

  const body = document.createElement('div');
  body.className = 'graph-pane__body';

  const emptyState = document.createElement('div');
  emptyState.className = 'graph-pane__empty';

  const emptyText = document.createElement('p');
  emptyText.className = 'graph-pane__empty-text';
  emptyText.textContent = 'No repository selected.';

  emptyState.append(emptyText);

  const errorBanner = document.createElement('div');
  errorBanner.className = 'graph-pane__error';
  errorBanner.hidden = true;

  const listContainer = document.createElement('div');
  listContainer.className = 'commit-list';
  listContainer.hidden = true;

  const listRows = document.createElement('div');
  listRows.className = 'commit-list__rows';
  listRows.setAttribute('role', 'list');

  const listFooter = document.createElement('div');
  listFooter.className = 'commit-list__footer';

  listContainer.append(listRows, listFooter);
  body.append(emptyState, errorBanner, listContainer);

  const copyToast = document.createElement('div');
  copyToast.className = 'graph-pane__copy-toast';
  copyToast.setAttribute('role', 'status');
  copyToast.setAttribute('aria-live', 'polite');
  copyToast.hidden = true;
  const branchBar = createBranchBar((hash) => void jumpToBranch(hash), cancelJump);
  root.append(header, branchBar.element, body, copyToast);

  let currentRepo: RepoState | null = null;
  let jumpTarget: string | null = null;
  const history = createCommitHistory((request) => window.electronAPI.git.getLog(request));
  let graphLayout: GraphLayout | null = null;
  let lastRange: ReturnType<typeof visibleRange> | undefined;
  let lastWidth = 0;
  let lastHeight = 0;
  let copyGeneration = 0;
  let copyToastTimerId: number | null = null;
  let renderFrameId: number | null = null;
  let isDestroyed = false;

  function updateHeader(): void {
    const { commits, hasMore, isLoading } = history;
    branchBar.setBusy(isLoading, jumpTarget !== null);
    if (!currentRepo) {
      title.textContent = 'Graph';
      subtitle.textContent = '';
      refreshButton.hidden = true;
      return;
    }

    const branchLabel = currentRepo.isDetachedHead
      ? 'detached HEAD'
      : currentRepo.branch ?? 'HEAD';
    title.textContent = `${currentRepo.repoName} (${branchLabel})`;
    title.title = title.textContent;
    refreshButton.hidden = false;
    refreshButton.disabled = isLoading;

    if (isLoading && commits.length === 0) {
      subtitle.textContent = 'Loading commits…';
    } else if (commits.length === 0) {
      subtitle.textContent = '';
    } else {
      subtitle.textContent = hasMore
        ? `${commits.length}+ commits`
        : `${commits.length} commit${commits.length === 1 ? '' : 's'}`;
    }
  }

  function updateFooter(): void {
    const { commits, hasMore, isLoading } = history;
    if (isLoading && commits.length > 0) {
      listFooter.textContent = 'Loading more commits…';
    } else if (hasMore) {
      listFooter.textContent = 'Scroll down to load more commits';
    } else if (commits.length > 0) {
      listFooter.textContent = `Showing all ${commits.length} reachable commit${commits.length === 1 ? '' : 's'}`;
    } else {
      listFooter.textContent = '';
    }
  }

  function updateThemeButton(): void {
    themeButton.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
    themeButton.title = `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`;
  }

  function showCopyToast(message: string, isError = false): void {
    if (copyToastTimerId !== null) {
      window.clearTimeout(copyToastTimerId);
    }
    copyToast.textContent = message;
    copyToast.classList.toggle('graph-pane__copy-toast--error', isError);
    copyToast.hidden = false;
    copyToastTimerId = window.setTimeout(() => {
      copyToast.hidden = true;
      copyToastTimerId = null;
    }, 2200);
  }

  async function copyCommitHash(hash: string): Promise<void> {
    const requestId = ++copyGeneration;
    try {
      await navigator.clipboard.writeText(hash);
      if (requestId !== copyGeneration || isDestroyed) {
        return;
      }
      showCopyToast('Commit hash copied');
    } catch (error) {
      if (requestId !== copyGeneration || isDestroyed) {
        return;
      }
      showCopyToast(
        `Unable to copy commit hash: ${error instanceof Error ? error.message : String(error)}`,
        true,
      );
    }
  }

  function activateCommitRow(commit: Commit): void {
    void copyCommitHash(commit.hash);
  }

  function scheduleVirtualRender(): void {
    if (renderFrameId !== null || isDestroyed) {
      return;
    }
    renderFrameId = requestAnimationFrame(() => {
      renderFrameId = null;
      renderGraph();
    });
  }

  function renderGraph(): void {
    const { commits } = history;

    if (commits.length === 0) {
      listRows.replaceChildren();
      listRows.style.height = '0px';
      return;
    }

    const { clientWidth, clientHeight, scrollTop } = listContainer;
    const range = visibleRange(commits.length, scrollTop, clientHeight);
    // Appends and replacements invalidate graphLayout, even for the same range.
    if (
      graphLayout && lastRange &&
      clientWidth === lastWidth && clientHeight === lastHeight &&
      range.visibleStart === lastRange.visibleStart && range.visibleEnd === lastRange.visibleEnd
    ) {
      return;
    }
    lastRange = range;
    lastWidth = clientWidth;
    lastHeight = clientHeight;
    graphLayout ??= layoutGraph(commits);
    const totalHeight = commits.length * ROW_HEIGHT_PX;
    const { visibleStart, visibleEnd } = range;
    const { graphCanvas, graphWidth } = renderGraphSvg(graphLayout, range, clientWidth - MIN_COMMIT_WIDTH_PX);

    listRows.style.height = `${totalHeight}px`;
    listRows.style.minWidth = `${graphWidth + MIN_COMMIT_WIDTH_PX}px`;

    listRows.replaceChildren(graphCanvas);

    const fragment = document.createDocumentFragment();
    for (let row = visibleStart; row < visibleEnd; row += 1) {
      const commit = commits[row];
      if (!commit) {
        continue;
      }
      const element = createCommitRow(commit, activateCommitRow);
      element.dataset.row = String(row);
      element.style.top = `${row * ROW_HEIGHT_PX}px`;
      element.style.left = `${graphWidth}px`;
      element.style.width = `calc(100% - ${graphWidth}px)`;
      fragment.appendChild(element);
    }
    listRows.appendChild(fragment);
  }

  function showNoRepoState(): void {
    emptyState.hidden = false;
    emptyText.textContent = 'No repository selected.';
    errorBanner.hidden = true;
    listContainer.hidden = true;
    listRows.replaceChildren();
    listRows.style.height = '0px';
  }

  function showEmptyRepoState(): void {
    emptyState.hidden = false;
    emptyText.textContent = 'This repository has no commits yet.';
    errorBanner.hidden = true;
    listContainer.hidden = true;
    listRows.replaceChildren();
    listRows.style.height = '0px';
  }

  function showErrorState(message: string): void {
    emptyState.hidden = true;
    errorBanner.hidden = false;
    errorBanner.textContent = message;
    listContainer.hidden = history.commits.length === 0;
  }

  function cancelJump(): void {
    jumpTarget = null;
    updateHeader();
  }

  async function jumpToBranch(hash: string): Promise<void> {
    if (history.isLoading || !currentRepo) {
      return;
    }
    jumpTarget = hash;
    let start = 0;
    try {
      // Older tips may be beyond the loaded pages. Only fetch more history
      // on request, and let a refresh or repository change cancel navigation.
      while (jumpTarget === hash) {
        const commits = history.commits;
        for (let row = start; row < commits.length; row++) {
          if (commits[row].hash === hash) {
            listContainer.scrollTop = Math.max(0, row * ROW_HEIGHT_PX - listContainer.clientHeight / 3);
            renderGraph();
            const target = listRows.querySelector<HTMLElement>(`[data-row="${row}"]`);
            if (target) {
              target.dataset.jump = '';
              listContainer.scrollLeft = Math.max(0, target.offsetLeft + MIN_COMMIT_WIDTH_PX - listContainer.clientWidth);
              target.focus({ preventScroll: true });
            }
            return;
          }
        }
        if (!history.hasMore) {
          showErrorState('Branch tip not found. Refresh the graph and try again.');
          return;
        }
        start = commits.length;
        await loadPage(false);
        if (history.commits.length <= start) {
          return;
        }
      }
    } finally {
      if (jumpTarget === hash) {
        cancelJump();
      }
    }
  }

  async function loadPage(reset: boolean): Promise<void> {
    if (!currentRepo || isDestroyed) {
      return;
    }

    if (reset) {
      jumpTarget = null;
    }
    const target = currentRepo;
    const pending = history.load(target.repoPath, reset);
    updateHeader();
    updateFooter();
    const result = await pending;
    if (!result || isDestroyed || currentRepo !== target || history.isLoading) {
      return;
    }

    if (!result.ok) {
      showErrorState(result.error);
      updateHeader();
      updateFooter();
      return;
    }

    errorBanner.hidden = true;

    if (reset) {
      branchBar.update(history.branches, target.branch);
    }
    if (reset && result.isEmptyRepo) {
      graphLayout = null;
      showEmptyRepoState();
      updateHeader();
      return;
    }

    if (reset && !result.sameRows) {
      listContainer.scrollTop = 0;
    }

    if (!result.unchanged) {
      graphLayout = null;
    }

    emptyState.hidden = true;
    listContainer.hidden = false;
    renderGraph();
    updateHeader();
    updateFooter();
  }

  const onScroll = (): void => {
    scheduleVirtualRender();
    if (history.isLoading || !history.hasMore || !currentRepo) {
      return;
    }
    const distanceFromBottom =
      listContainer.scrollHeight - listContainer.scrollTop - listContainer.clientHeight;
    if (distanceFromBottom <= SCROLL_LOAD_THRESHOLD_PX) {
      void loadPage(false);
    }
  };

  const onRefreshClick = (): void => {
    if (!currentRepo || history.isLoading) {
      return;
    }
    void loadPage(true);
  };

  const onThemeClick = (): void => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset['theme'] = theme;
    localStorage.setItem('git-graph-terminal-theme', theme);
    updateThemeButton();
    for (const listener of themeListeners) {
      listener(theme);
    }
  };

  const listResizeObserver = new ResizeObserver(scheduleVirtualRender);
  listResizeObserver.observe(listContainer);
  listContainer.addEventListener('scroll', onScroll);
  refreshButton.addEventListener('click', onRefreshClick);
  themeButton.addEventListener('click', onThemeClick);

  updateThemeButton();
  updateHeader();
  showNoRepoState();

  return {
    element: root,
    getTheme(): ThemeMode {
      return theme;
    },
    onThemeChange(listener: (nextTheme: ThemeMode) => void): () => void {
      themeListeners.add(listener);
      return () => {
        themeListeners.delete(listener);
      };
    },
    setRepo(repo: RepoState | null): void {
      currentRepo = repo;
      jumpTarget = null;
      branchBar.update([], null);
      listContainer.scrollLeft = 0;
      history.clear();
      graphLayout = null;
      copyGeneration += 1;
      if (copyToastTimerId !== null) {
        window.clearTimeout(copyToastTimerId);
        copyToastTimerId = null;
      }
      copyToast.hidden = true;

      if (!repo) {
        showNoRepoState();
        updateHeader();
        return;
      }

      emptyState.hidden = true;
      errorBanner.hidden = true;
      listContainer.hidden = false;
      listRows.replaceChildren();
      void loadPage(true);
    },
    refresh(): void {
      if (!currentRepo) {
        return;
      }
      void loadPage(true);
    },
    destroy(): void {
      isDestroyed = true;
      jumpTarget = null;
      branchBar.destroy();
      history.clear();
      if (renderFrameId !== null) {
        cancelAnimationFrame(renderFrameId);
      }
      if (copyToastTimerId !== null) {
        window.clearTimeout(copyToastTimerId);
      }
      listResizeObserver.disconnect();
      listContainer.removeEventListener('scroll', onScroll);
      refreshButton.removeEventListener('click', onRefreshClick);
      themeButton.removeEventListener('click', onThemeClick);
      themeListeners.clear();
      root.remove();
    },
  };
}
