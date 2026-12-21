import type { Commit, ElectronAPI } from '../../shared/ipc';

const PAGE_SIZE = 500;

export function createCommitHistory(getLog: ElectronAPI['git']['getLog']) {
  let commits: Commit[] = [];
  let generation = 0;
  let hasMore = false;
  let loading = false;

  function clear(): void {
    generation += 1;
    commits = [];
    hasMore = false;
    loading = false;
  }

  async function load(repoPath: string, reset: boolean) {
    if (!reset && (loading || !hasMore)) {
      return;
    }
    const id = reset ? ++generation : generation;
    loading = true;
    // Git returns at most PAGE_SIZE commits. Skip only rows already displayed.
    const result = await getLog({
      repoPath,
      limit: PAGE_SIZE,
      skip: reset ? 0 : commits.length,
    }).catch((error: unknown) => ({
      ok: false as const,
      error: error instanceof Error ? error.message : String(error),
    }));

    // A replacement history owns the loading flag and all subsequent rows.
    if (id !== generation) {
      return;
    }
    loading = false;
    if (!result.ok) {
      return result;
    }
    if (reset) {
      commits = [];
    }
    commits.push(...result.commits);
    hasMore = result.hasMore;
    return result;
  }

  return {
    clear,
    load,
    get commits(): readonly Commit[] { return commits; },
    get hasMore() { return hasMore; },
    get isLoading() { return loading; },
  };
}
