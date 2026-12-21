import type { Commit } from '../../shared/ipc';

export interface GraphLayoutNode {
  commit: Commit;
  row: number;
  lane: number;
}

export interface GraphLayoutEdge {
  fromRow: number;
  toRow: number;
  fromLane: number;
  toLane: number;
  viaLane?: number;
  colorIndex: number;
}

export interface GraphLayout {
  nodes: GraphLayoutNode[];
  edges: GraphLayoutEdge[];
  laneCount: number;
  hasHead: boolean;
}

export function layoutGraph(commits: readonly Commit[]): GraphLayout {
  const nodes: GraphLayoutNode[] = [];
  const edges: GraphLayoutEdge[] = [];
  const laneByCommit = new Map<string, number>();
  const commitIndex = new Map(commits.map((commit, index) => [commit.hash, index]));
  const head = commits.find((commit) => commit.refs.some((ref) => ref.isHeadTarget));
  // Other tips can precede HEAD and claim a shared ancestor first. Reserve
  // lane zero for the first-parent chain before placing any of those tips.
  let next = head?.hash;
  for (const commit of commits) {
    if (commit.hash === next) {
      laneByCommit.set(commit.hash, 0);
      next = commit.parents[0];
    }
  }
  if (next) laneByCommit.set(next, 0);

  // Keep the source lane occupied until a line actually joins its parent.
  const busyUntil: number[] = head ? [commits.length] : [];

  function freeLane(row: number): number {
    const lane = busyUntil.findIndex(end => end < row);
    return lane < 0 ? busyUntil.length : lane;
  }

  commits.forEach((commit, row) => {
    const lane = laneByCommit.get(commit.hash) ?? freeLane(row);
    busyUntil[lane] = head && lane === 0 ? commits.length : row;
    nodes.push({ commit, row, lane });

    commit.parents.forEach((parentHash, parentIndex) => {
      // Extend the line to the page boundary until its parent is loaded.
      const parentRow = commitIndex.get(parentHash) ?? commits.length;
      const known = laneByCommit.get(parentHash);
      const viaLane = parentIndex === 0 ? lane : freeLane(row);
      const parentLane = known ?? viaLane;
      laneByCommit.set(parentHash, parentLane);
      // A secondary parent may already have a line of its own.
      const separate = viaLane !== parentLane && parentRow > row + 1;
      if (known === undefined || separate) {
        busyUntil[viaLane] = known === undefined ? parentRow : parentRow - 1;
      }
      const colorIndex = head && parentIndex > 0 ? (separate ? viaLane : parentLane) : lane;
      edges.push({
        fromRow: row,
        toRow: parentRow,
        fromLane: lane,
        toLane: parentLane,
        ...(separate ? { viaLane } : {}),
        colorIndex,
      });
    });
  });

  return {
    nodes,
    edges,
    laneCount: Math.max(1, busyUntil.length),
    hasHead: Boolean(head),
  };
}
