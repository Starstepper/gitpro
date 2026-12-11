import { describe, expect, it } from 'vitest';
import type { Commit } from '../../shared/ipc';
import { layoutGraph } from './GraphLayout';

function commit(hash: string, parents: string[] = []): Commit {
  return {
    hash,
    shortHash: hash.slice(0, 7),
    parents,
    authorName: 'Test',
    authorEmail: 'test@example.com',
    authorDate: '2026-12-11T20:00:00+01:00',
    refs: [],
    subject: hash,
  };
}

describe('layoutGraph', () => {
  it('lays out linear history in lane zero', () => {
    const layout = layoutGraph([
      commit('c', ['b']),
      commit('b', ['a']),
      commit('a'),
    ]);

    expect(layout.nodes.map((node) => node.lane)).toEqual([0, 0, 0]);
    expect(layout.laneCount).toBe(1);
  });

  it('lays out a simple merge with the mainline and feature lanes', () => {
    const layout = layoutGraph([
      commit('merge', ['main', 'feature']),
      commit('main', ['base']),
      commit('feature', ['base']),
      commit('base'),
    ]);

    expect(layout.nodes.map((node) => node.lane)).toEqual([0, 0, 1, 0]);
    expect(layout.edges).toContainEqual({
      fromRow: 0,
      toRow: 1,
      fromLane: 0,
      toLane: 0,
      colorIndex: 0,
    });
    expect(layout.edges).toContainEqual({
      fromRow: 0,
      toRow: 2,
      fromLane: 0,
      toLane: 1,
      colorIndex: 0,
    });
  });

  it('uses separate lanes for octopus merge parents', () => {
    const layout = layoutGraph([
      commit('merge', ['main', 'branch-a', 'branch-b']),
      commit('main', ['base']),
      commit('branch-a', ['base']),
      commit('branch-b', ['base']),
      commit('base'),
    ]);

    expect(layout.laneCount).toBeGreaterThanOrEqual(3);
  });

  it('keeps a long-lived branch lane stable', () => {
    const layout = layoutGraph([
      commit('tip', ['main']),
      commit('main', ['m2']),
      commit('feature', ['f2']),
      commit('m2', ['base']),
      commit('f2', ['base']),
      commit('base'),
    ]);

    expect(layout.nodes.find((node) => node.commit.hash === 'feature')?.lane).toBe(1);
  });

  it('lays out root commits safely', () => {
    const layout = layoutGraph([commit('root')]);

    expect(layout.nodes).toEqual([{ commit: commit('root'), row: 0, lane: 0 }]);
    expect(layout.edges).toEqual([]);
  });
});
