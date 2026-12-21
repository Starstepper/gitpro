import { expect, it } from 'vitest';
import { createTerminalTree } from './terminalTree';

it('promotes a nested split and selects its first terminal when closing its sibling', () => {
  const tree = createTerminalTree<{ id: string }, string>();
  const a = tree.add({ id: 'a' });
  const b = tree.add({ id: 'b' });
  tree.split(a, b, 'outer');
  const c = tree.add({ id: 'c' });
  tree.split(b, c, 'inner');
  const removed = tree.remove(a);
  expect(removed?.nextActive).toBe(b);
  expect(removed?.view).toBe('outer');
  const remaining: string[] = [];
  tree.visitSplits(view => remaining.push(view));
  expect(remaining).toEqual(['inner']);
  expect(tree.remove(b)?.nextActive).toBe(c);
  expect(tree.remove(c)).toBeNull();
  const reopened = tree.add({ id: 'new' });
  expect(tree.remove(reopened)).toBeNull();
});

it('reconnects a surviving leaf on either side of the parent split', () => {
  const tree = createTerminalTree<{ id: number }, number>();
  const a = tree.add({ id: 1 });
  const b = tree.add({ id: 2 });
  tree.split(a, b, 1);
  const c = tree.add({ id: 3 });
  tree.split(a, c, 2);
  const d = tree.add({ id: 4 });
  tree.split(b, d, 3);
  expect(tree.remove(c)?.nextActive).toBe(a);
  expect(tree.remove(b)?.nextActive).toBe(d);
  expect(tree.remove(a)?.nextActive).toBe(d);
  expect(d.parent).toBeNull();
});
