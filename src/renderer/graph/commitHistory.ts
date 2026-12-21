import type { Commit, ElectronAPI, GraphBranch } from '../../shared/ipc';

const PAGE_SIZE = 500;

function sameDecorations(previous: Commit, next: Commit): boolean {
  return previous.refs.length === next.refs.length && previous.refs.every((ref, i) => {
    const other = next.refs[i];
    return ref.kind === other.kind && ref.name === other.name && ref.isHeadTarget === other.isHeadTarget;
  });
}

export function createCommitHistory(getLog: ElectronAPI['git']['getLog']) {
  let commits: Commit[] = [];
  let branches: GraphBranch[] = [];
  let generation = 0;
  let hasMore = false;
  let loading = false;

  function clear(): void {
    generation += 1;
    commits = [];
    branches = [];
    hasMore = false;
    loading = false;
  }

  async function load(repoPath: string, reset: boolean) {
    if (!reset && (loading || !hasMore)) {
      return;
    }
    const id = reset ? ++generation : generation;
    loading = true;
    // Recheck decorations on every loaded row. Branches and tags can move
    // independently of HEAD. Git may cap a large refresh below the requested size.
    const target = reset ? Math.max(PAGE_SIZE, commits.length) : PAGE_SIZE;
    const rows: Commit[] = [];
    let tips: GraphBranch[] = [];
    try {
      let more: boolean;
      do {
        const result = await getLog({
          repoPath,
          limit: target - rows.length,
          skip: (reset ? 0 : commits.length) + rows.length,
        });
        if (id !== generation) {
          return;
        }
        if (!result.ok) {
          return result;
        }
        if (reset && rows.length === 0) {
          tips = result.branches ?? [];
        }
        rows.push(...result.commits);
        more = result.hasMore && result.commits.length > 0;
      } while (target > PAGE_SIZE && more && rows.length < target);

      const sameRows = reset && rows.length === commits.length &&
        rows.every((row, i) => row.hash === commits[i].hash);
      const unchanged = sameRows && rows.every((row, i) => sameDecorations(commits[i], row));
      if (!reset) {
        commits.push(...rows);
      } else if (!unchanged) {
        commits = rows;
      }
      hasMore = more;
      if (reset) {
        branches = tips;
      }
      return { ok: true as const, sameRows, unchanged, isEmptyRepo: commits.length === 0 };
    } catch (error) {
      if (id === generation) {
        return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
      }
    } finally {
      // An obsolete request must never clear a newer request's loading flag.
      if (id === generation) {
        loading = false;
      }
    }
  }

  return {
    clear,
    load,
    get commits(): readonly Commit[] { return commits; },
    get branches(): readonly GraphBranch[] { return branches; },
    get hasMore() { return hasMore; },
    get isLoading() { return loading; },
  };
}
