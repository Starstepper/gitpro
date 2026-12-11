import type { Commit, RepoState } from '../../shared/ipc';
import { layoutGraph } from './GraphLayout';

const PAGE_SIZE = 500;
const SCROLL_LOAD_THRESHOLD_PX = 200;
const ROW_HEIGHT_PX = 32;
const LANE_WIDTH_PX = 18;
const GRAPH_X_OFFSET_PX = 10;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const LANE_COLORS = ['#60a5fa', '#a78bfa', '#34d399', '#f472b6', '#f59e0b', '#22d3ee'];

export interface GraphPaneInstance {
  element: HTMLElement;
  setRepo(repo: RepoState | null): void;
  refresh(): void;
  destroy(): void;
}

function formatCommitDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function createGraphPane(): GraphPaneInstance {
  const root = document.createElement('section');
  root.className = 'graph-pane';
  root.setAttribute('aria-label', 'Graph');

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

  header.append(titleWrap, refreshButton);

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
  root.append(header, body);

  let currentRepo: RepoState | null = null;
  let commits: Commit[] = [];
  let hasMore = false;
  let isLoading = false;
  let loadGeneration = 0;
  let isDestroyed = false;

  function updateHeader(): void {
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

  function createCommitRow(commit: Commit): HTMLElement {
    const row = document.createElement('div');
    row.className = 'commit-row';
    row.setAttribute('role', 'listitem');
    const isHead = commit.refs.some((ref) => ref.isHeadTarget);
    if (isHead) {
      row.classList.add('commit-row--head');
      row.setAttribute('aria-current', 'true');
    }

    const subjectWrap = document.createElement('div');
    subjectWrap.className = 'commit-row__subject-wrap';

    const subject = document.createElement('span');
    subject.className = 'commit-row__subject';
    subject.textContent = commit.subject || '(no commit message)';
    subject.title = commit.subject;

    const refs = document.createElement('span');
    refs.className = 'commit-row__refs';
    for (const ref of commit.refs) {
      const chip = document.createElement('span');
      chip.className = `commit-row__ref commit-row__ref--${ref.kind}`;
      if (ref.isHeadTarget) {
        chip.classList.add('commit-row__ref--head');
      }
      chip.textContent = ref.kind === 'head' ? 'HEAD' : ref.name;
      chip.title = ref.isHeadTarget ? `${ref.name} (HEAD)` : ref.name;
      refs.appendChild(chip);
    }
    subjectWrap.append(subject, refs);

    const author = document.createElement('span');
    author.className = 'commit-row__author';
    author.textContent = commit.authorName;
    author.title = commit.authorEmail
      ? `${commit.authorName} <${commit.authorEmail}>`
      : commit.authorName;

    const date = document.createElement('span');
    date.className = 'commit-row__date';
    date.textContent = formatCommitDate(commit.authorDate);
    date.title = commit.authorDate;

    const hash = document.createElement('span');
    hash.className = 'commit-row__hash';
    hash.textContent = commit.shortHash;
    hash.title = commit.hash;

    row.append(subjectWrap, author, date, hash);
    return row;
  }

  function renderGraph(): void {
    listRows.replaceChildren();

    if (commits.length === 0) {
      return;
    }

    const layout = layoutGraph(commits);
    const graphWidth = Math.max(36, layout.laneCount * LANE_WIDTH_PX + 18);

    const graphCanvas = document.createElementNS(SVG_NAMESPACE, 'svg');
    graphCanvas.classList.add('commit-list__graph');
    graphCanvas.setAttribute('aria-hidden', 'true');
    graphCanvas.setAttribute('width', String(graphWidth));
    graphCanvas.setAttribute('height', String(commits.length * ROW_HEIGHT_PX));
    graphCanvas.setAttribute(
      'viewBox',
      `0 0 ${graphWidth} ${commits.length * ROW_HEIGHT_PX}`,
    );

    for (const edge of layout.edges) {
      const fromX = GRAPH_X_OFFSET_PX + edge.fromLane * LANE_WIDTH_PX;
      const toX = GRAPH_X_OFFSET_PX + edge.toLane * LANE_WIDTH_PX;
      const fromY = edge.fromRow * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
      const toY = edge.toRow * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
      const midY = fromY + (toY - fromY) / 2;

      const path = document.createElementNS(SVG_NAMESPACE, 'path');
      path.setAttribute(
        'd',
        fromX === toX
          ? `M ${fromX} ${fromY} L ${toX} ${toY}`
          : `M ${fromX} ${fromY} C ${fromX} ${midY}, ${toX} ${midY}, ${toX} ${toY}`,
      );
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', LANE_COLORS[edge.colorIndex % LANE_COLORS.length]);
      path.setAttribute('stroke-width', '2');
      graphCanvas.appendChild(path);
    }

    for (const node of layout.nodes) {
      const x = GRAPH_X_OFFSET_PX + node.lane * LANE_WIDTH_PX;
      const y = node.row * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
      const dot = document.createElementNS(SVG_NAMESPACE, 'circle');
      const isHead = node.commit.refs.some((ref) => ref.isHeadTarget);
      dot.setAttribute('cx', String(x));
      dot.setAttribute('cy', String(y));
      dot.setAttribute('r', isHead ? '5' : '4');
      dot.setAttribute('fill', LANE_COLORS[node.lane % LANE_COLORS.length]);
      dot.setAttribute('stroke', isHead ? '#f8fafc' : '#1b1e25');
      dot.setAttribute('stroke-width', isHead ? '2.5' : '2');
      if (isHead) {
        dot.classList.add('commit-graph__head');
      }
      graphCanvas.appendChild(dot);
    }

    listRows.style.paddingLeft = `${graphWidth}px`;
    listRows.prepend(graphCanvas);

    const fragment = document.createDocumentFragment();
    for (const commit of commits) {
      fragment.appendChild(createCommitRow(commit));
    }
    listRows.appendChild(fragment);
  }

  function renderAppendedCommits(_newCommits: Commit[]): void {
    renderGraph();
  }

  function showNoRepoState(): void {
    emptyState.hidden = false;
    emptyText.textContent = 'No repository selected.';
    errorBanner.hidden = true;
    listContainer.hidden = true;
    listRows.replaceChildren();
  }

  function showEmptyRepoState(): void {
    emptyState.hidden = false;
    emptyText.textContent = 'This repository has no commits yet.';
    errorBanner.hidden = true;
    listContainer.hidden = true;
    listRows.replaceChildren();
  }

  function showErrorState(message: string): void {
    emptyState.hidden = true;
    errorBanner.hidden = false;
    errorBanner.textContent = message;
    listContainer.hidden = commits.length === 0;
  }

  async function loadPage(skip: number, reset: boolean): Promise<void> {
    if (!currentRepo || isDestroyed) {
      return;
    }

    const generation = reset ? ++loadGeneration : loadGeneration;
    const targetRepoPath = currentRepo.repoPath;

    isLoading = true;
    updateHeader();
    updateFooter();

    const result = await window.electronAPI.git.getLog({
      repoPath: targetRepoPath,
      limit: PAGE_SIZE,
      skip,
    });

    if (isDestroyed || generation !== loadGeneration) {
      return;
    }

    isLoading = false;

    if (!result.ok) {
      showErrorState(result.error);
      updateHeader();
      updateFooter();
      return;
    }

    errorBanner.hidden = true;

    if (reset && result.isEmptyRepo) {
      commits = [];
      hasMore = false;
      showEmptyRepoState();
      updateHeader();
      return;
    }

    if (reset) {
      commits = [];
      listRows.replaceChildren();
      listContainer.scrollTop = 0;
    }

    commits.push(...result.commits);
    hasMore = result.hasMore;

    emptyState.hidden = true;
    listContainer.hidden = false;
    renderAppendedCommits(result.commits);
    updateHeader();
    updateFooter();
  }

  const onScroll = (): void => {
    if (isLoading || !hasMore || !currentRepo) {
      return;
    }
    const distanceFromBottom =
      listContainer.scrollHeight - listContainer.scrollTop - listContainer.clientHeight;
    if (distanceFromBottom <= SCROLL_LOAD_THRESHOLD_PX) {
      void loadPage(commits.length, false);
    }
  };

  const onRefreshClick = (): void => {
    if (!currentRepo || isLoading) {
      return;
    }
    void loadPage(0, true);
  };

  listContainer.addEventListener('scroll', onScroll);
  refreshButton.addEventListener('click', onRefreshClick);

  updateHeader();
  showNoRepoState();

  return {
    element: root,
    setRepo(repo: RepoState | null): void {
      currentRepo = repo;
      loadGeneration += 1;
      commits = [];
      hasMore = false;
      isLoading = false;

      if (!repo) {
        showNoRepoState();
        updateHeader();
        return;
      }

      emptyState.hidden = true;
      errorBanner.hidden = true;
      listContainer.hidden = false;
      listRows.replaceChildren();
      void loadPage(0, true);
    },
    refresh(): void {
      if (!currentRepo) {
        return;
      }
      void loadPage(0, true);
    },
    destroy(): void {
      isDestroyed = true;
      listContainer.removeEventListener('scroll', onScroll);
      refreshButton.removeEventListener('click', onRefreshClick);
      root.remove();
    },
  };
}
