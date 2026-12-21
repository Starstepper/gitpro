import type { GraphLayoutEdge } from './GraphLayout';

const VIRTUAL_OVERSCAN_ROWS = 8;
export const ROW_HEIGHT_PX = 32;

// The end is exclusive, including when overscan reaches the last loaded row.
export function visibleRange(count: number, scrollTop: number, clientHeight: number) {
  const viewportHeight = Math.max(ROW_HEIGHT_PX, clientHeight);
  const firstVisibleRow = Math.min(
    count,
    Math.floor(scrollTop / ROW_HEIGHT_PX),
  );
  const visibleStart = Math.max(0, firstVisibleRow - VIRTUAL_OVERSCAN_ROWS);
  const visibleEnd = Math.min(
    count,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT_PX) +
      VIRTUAL_OVERSCAN_ROWS,
  );
  const visibleTop = visibleStart * ROW_HEIGHT_PX;
  const visibleHeight = Math.max(ROW_HEIGHT_PX, (visibleEnd - visibleStart) * ROW_HEIGHT_PX);
  return { visibleStart, visibleEnd, visibleTop, visibleHeight };
}

export function* visibleEdges(
  edges: readonly GraphLayoutEdge[],
  visibleStart: number,
  visibleEnd: number,
) {
  // layoutGraph emits edges in source row order. Earlier edges can cross the
  // entire viewport even when neither endpoint is visible.
  for (const edge of edges) {
    if (edge.fromRow >= visibleEnd) {
      break;
    }
    if (edge.toRow >= visibleStart) {
      yield edge;
    }
  }
}
