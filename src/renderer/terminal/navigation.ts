export type TerminalArrowDirection = 'left' | 'right' | 'up' | 'down';

export interface TerminalBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function findTerminalInDirection(
  source: TerminalBounds,
  candidates: readonly TerminalBounds[],
  direction: TerminalArrowDirection,
): number | null {
  const sourceX = (source.left + source.right) / 2;
  const sourceY = (source.top + source.bottom) / 2;
  let closestIndex = -1;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const deltaX = (candidate.left + candidate.right) / 2 - sourceX;
    const deltaY = (candidate.top + candidate.bottom) / 2 - sourceY;
    const isInDirection =
      direction === 'left'
        ? deltaX < 0
        : direction === 'right'
          ? deltaX > 0
          : direction === 'up'
            ? deltaY < 0
            : deltaY > 0;
    if (!isInDirection) {
      continue;
    }

    const distance = Math.hypot(deltaX, deltaY);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestIndex = index;
    }
  }

  return closestIndex === -1 ? null : closestIndex;
}
