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
  it('reserves the active first-parent line even when a remote reaches the base first', () => {
    const head = commit('local', ['main', 'topic']);
    head.refs.push({ name: 'main', kind: 'branch', isHeadTarget: true });
    const layout = layoutGraph([
      commit('remote', ['base']), head, commit('topic', ['base']),
      commit('main', ['base']), commit('base'), commit('unrelated'),
    ]);
    expect(layout.hasHead).toBe(true);
    expect(layout.nodes.map(n => n.lane)).toEqual([1, 0, 2, 0, 0, 1]);
    expect(layout.edges[0]).toMatchObject({ viaLane: 1, toLane: 0, toRow: 4 });
    expect(layout.edges.filter(e => e.colorIndex === 0).map(e => [e.fromRow, e.toRow]))
      .toEqual([[1, 3], [3, 4]]);
  });

  it('continues independent lines to parents beyond the page boundary', () => {
    const head = commit('local', ['older']);
    head.refs.push({ name: 'main', kind: 'branch', isHeadTarget: true });
    const layout = layoutGraph([commit('remote', ['old-topic']), head, commit('other')]);
    expect(layout.nodes.map(n => n.lane)).toEqual([1, 0, 2]);
    expect(layout.edges).toMatchObject([
      { fromLane: 1, toLane: 1, toRow: 3 },
      { fromLane: 0, toLane: 0, toRow: 3 },
    ]);
  });

  it('draws a remote ahead of detached HEAD joining the highlighted line', () => {
    const head = commit('head', ['base']);
    head.refs.push({ name: 'HEAD', kind: 'head', isHeadTarget: true });
    const layout = layoutGraph([commit('remote', ['head']), head, commit('base')]);
    expect(layout.nodes.map(n => n.lane)).toEqual([1, 0, 0]);
    expect(layout.edges[0]).toMatchObject({ fromLane: 1, toLane: 0, colorIndex: 1 });
  });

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
