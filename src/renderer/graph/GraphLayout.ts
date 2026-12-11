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
  colorIndex: number;
}

export interface GraphLayout {
  nodes: GraphLayoutNode[];
  edges: GraphLayoutEdge[];
  laneCount: number;
}

export function layoutGraph(commits: readonly Commit[]): GraphLayout {
  const nodes: GraphLayoutNode[] = [];
  const edges: GraphLayoutEdge[] = [];
  const laneByCommit = new Map<string, number>();
  const activeCommitByLane: Array<string | null> = [];
  const commitIndex = new Map(commits.map((commit, index) => [commit.hash, index]));

  function laneForCommit(commitHash: string): number {
    const knownLane = laneByCommit.get(commitHash);
    if (knownLane !== undefined) {
      return knownLane;
    }

    const activeLane = activeCommitByLane.findIndex((hash) => hash === commitHash);
    if (activeLane >= 0) {
      laneByCommit.set(commitHash, activeLane);
      return activeLane;
    }

    const unusedLane = activeCommitByLane.findIndex((hash) => hash === null);
    const lane = unusedLane >= 0 ? unusedLane : activeCommitByLane.length;
    activeCommitByLane[lane] = commitHash;
    laneByCommit.set(commitHash, lane);
    return lane;
  }

  commits.forEach((commit, row) => {
    const lane = laneForCommit(commit.hash);
    activeCommitByLane[lane] = null;
    nodes.push({ commit, row, lane });

    commit.parents.forEach((parentHash, parentIndex) => {
      const parentRow = commitIndex.get(parentHash);
      let parentLane: number;

      if (laneByCommit.has(parentHash)) {
        parentLane = laneByCommit.get(parentHash) as number;
      } else if (parentIndex === 0) {
        parentLane = lane;
      } else {
        const freeLane = activeCommitByLane.findIndex((hash, index) =>
          hash === null && index !== lane,
        );
        parentLane = freeLane >= 0 ? freeLane : activeCommitByLane.length;
      }

      laneByCommit.set(parentHash, parentLane);
      activeCommitByLane[parentLane] = parentHash;

      if (parentRow !== undefined) {
        edges.push({
          fromRow: row,
          toRow: parentRow,
          fromLane: lane,
          toLane: parentLane,
          colorIndex: lane,
        });
      }
    });
  });

  return {
    nodes,
    edges,
    laneCount: Math.max(
      1,
      ...nodes.map((node) => node.lane + 1),
      ...edges.map((edge) => Math.max(edge.fromLane + 1, edge.toLane + 1)),
    ),
  };
}
