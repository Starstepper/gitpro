export type TerminalLeaf<T, S> = T & {
  kind: 'terminal';
  parent: Split<T, S> | null;
};

interface Split<T, S> {
  kind: 'split';
  view: S;
  first: Node<T, S>;
  second: Node<T, S>;
  parent: Split<T, S> | null;
}

type Node<T, S> = TerminalLeaf<T, S> | Split<T, S>;

export function createTerminalTree<T, S>() {
  let root: Node<T, S> | null = null;

  function replace(node: Node<T, S>, replacement: Node<T, S>): void {
    const parent = node.parent;
    replacement.parent = parent;
    if (!parent) {
      root = replacement;
    } else if (parent.first === node) {
      parent.first = replacement;
    } else {
      parent.second = replacement;
    }
  }

  function firstLeaf(node: Node<T, S>): TerminalLeaf<T, S> {
    return node.kind === 'terminal' ? node : firstLeaf(node.first);
  }

  function visitSplits(visit: (view: S) => void, node = root): void {
    if (node?.kind === 'split') {
      visit(node.view);
      visitSplits(visit, node.first);
      visitSplits(visit, node.second);
    }
  }

  return {
    add(value: T): TerminalLeaf<T, S> {
      const leaf: TerminalLeaf<T, S> = { ...value, kind: 'terminal', parent: null };
      root ??= leaf;
      return leaf;
    },
    split(source: TerminalLeaf<T, S>, next: TerminalLeaf<T, S>, view: S): void {
      const split: Split<T, S> = {
        kind: 'split', view, first: source, second: next, parent: null,
      };
      replace(source, split);
      source.parent = split;
      next.parent = split;
    },
    remove(leaf: TerminalLeaf<T, S>) {
      const parent = leaf.parent;
      if (!parent) {
        root = null;
        return null;
      }
      const sibling = parent.first === leaf ? parent.second : parent.first;
      replace(parent, sibling);
      leaf.parent = null;
      return { view: parent.view, sibling, nextActive: firstLeaf(sibling) };
    },
    visitSplits,
  };
}
