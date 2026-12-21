import type { GraphLayout, GraphLayoutEdge } from './GraphLayout';
import { ROW_HEIGHT_PX, visibleEdges, type visibleRange } from './visibleRange';

const GRAPH_X_OFFSET_PX = 10;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const LANE_COLORS = ['#8896ab', '#ad87de', '#39ab91', '#d781a8', '#d59446', '#4399b4'];

function edgePath(edge: GraphLayoutEdge, laneX: (lane: number) => number): string {
  const x = laneX(edge.fromLane);
  const end = laneX(edge.toLane);
  const via = laneX(edge.viaLane ?? edge.toLane);
  const y = (edge.fromRow + 0.5) * ROW_HEIGHT_PX;
  const bottom = (edge.toRow + 0.5) * ROW_HEIGHT_PX;
  let d = `M ${x} ${y}`;
  // Change lanes between adjacent rows so a long edge cannot cross an unrelated dot.
  if (x !== via) {
    const mid = y + ROW_HEIGHT_PX / 2;
    d += ` C ${x} ${mid}, ${via} ${mid}, ${via} ${y + ROW_HEIGHT_PX}`;
  }
  if (via === end) return d + ` V ${bottom}`;
  const mid = bottom - ROW_HEIGHT_PX / 2;
  return d + ` V ${bottom - ROW_HEIGHT_PX} C ${via} ${mid}, ${end} ${mid}, ${end} ${bottom}`;
}

export function renderGraphSvg(layout: GraphLayout, range: ReturnType<typeof visibleRange>, availableWidth: number) {
  const { visibleStart, visibleEnd, visibleTop, visibleHeight } = range;
  const laneWidth = Math.max(12, Math.min(18, Math.floor((availableWidth - 18) / layout.laneCount)));
  const laneX = (lane: number) => GRAPH_X_OFFSET_PX + lane * laneWidth;
  const graphWidth = Math.max(36, layout.laneCount * laneWidth + 18);
  const graphCanvas = document.createElementNS(SVG_NAMESPACE, 'svg');
  graphCanvas.classList.add('commit-list__graph');
  graphCanvas.setAttribute('aria-hidden', 'true');
  graphCanvas.setAttribute('width', String(graphWidth));
  graphCanvas.setAttribute('height', String(visibleHeight));
  graphCanvas.setAttribute(
    'viewBox',
    `0 ${visibleTop} ${graphWidth} ${visibleHeight}`,
  );
  graphCanvas.style.top = `${visibleTop}px`;

  for (const edge of visibleEdges(layout.edges, visibleStart, visibleEnd)) {
    const path = document.createElementNS(SVG_NAMESPACE, 'path');
    path.setAttribute('d', edgePath(edge, laneX));
    path.setAttribute('fill', 'none');
    const active = layout.hasHead && edge.fromLane === 0 && edge.toLane === 0;
    path.setAttribute('stroke', active ? 'var(--graph-current)' : LANE_COLORS[edge.colorIndex % LANE_COLORS.length]);
    path.setAttribute('stroke-width', active ? '3' : '2');
    path.setAttribute('opacity', active ? '1' : '0.8');
    graphCanvas.appendChild(path);
  }

  for (let row = visibleStart; row < visibleEnd; row += 1) {
    const node = layout.nodes[row];
    if (!node) {
      continue;
    }
    const x = laneX(node.lane);
    const y = node.row * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
    const dot = document.createElementNS(SVG_NAMESPACE, 'circle');
    const isHead = node.commit.refs.some((ref) => ref.isHeadTarget);
    const active = layout.hasHead && node.lane === 0;
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('r', isHead ? '6' : active ? '4.5' : '4');
    dot.setAttribute('fill', active ? 'var(--graph-current)' : LANE_COLORS[node.lane % LANE_COLORS.length]);
    dot.setAttribute('stroke', isHead ? 'var(--color-text)' : 'var(--color-surface)');
    dot.setAttribute('stroke-width', isHead ? '2.5' : '2');
    dot.style.pointerEvents = 'auto';
    const dotTitle = document.createElementNS(SVG_NAMESPACE, 'title');
    dotTitle.textContent = node.commit.hash;
    dot.appendChild(dotTitle);
    if (isHead) {
      dot.classList.add('commit-graph__head');
    }
    graphCanvas.appendChild(dot);
  }

  return { graphCanvas, graphWidth };
}
