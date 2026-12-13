import { describe, expect, it } from 'vitest';
import { findTerminalInDirection, type TerminalBounds } from './navigation';

const source: TerminalBounds = { left: 0, right: 100, top: 0, bottom: 100 };
const right: TerminalBounds = { left: 100, right: 200, top: 0, bottom: 100 };
const lower: TerminalBounds = { left: 0, right: 100, top: 100, bottom: 200 };

describe('findTerminalInDirection', () => {
  it('chooses the nearest terminal in the requested direction', () => {
    expect(findTerminalInDirection(source, [lower, right], 'right')).toBe(1);
    expect(findTerminalInDirection(source, [right, lower], 'down')).toBe(1);
  });

  it('returns null when no terminal exists in that direction', () => {
    expect(findTerminalInDirection(source, [right], 'left')).toBeNull();
    expect(findTerminalInDirection(source, [], 'up')).toBeNull();
  });
});
