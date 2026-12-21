import type { GraphLayout } from './GraphLayout';
import { ROW_HEIGHT_PX, type visibleRange } from './visibleRange';

const LANE_WIDTH_PX = 18;
const GRAPH_X_OFFSET_PX = 10;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const LANE_COLORS = ['#60a5fa', '#a78bfa', '#34d399', '#f472b6', '#f59e0b', '#22d3ee'];

export function renderGraphSvg(layout: GraphLayout, range: ReturnType<typeof visibleRange>) {
  const { visibleStart, visibleEnd, visibleTop, visibleHeight } = range;
  const graphWidth = Math.max(36, layout.laneCount * LANE_WIDTH_PX + 18);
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

  for (const edge of layout.edges) {
    if (edge.toRow < visibleStart || edge.fromRow >= visibleEnd) {
      continue;
    }
    const fromX = GRAPH_X_OFFSET_PX + edge.fromLane * LANE_WIDTH_PX;
    const toX = GRAPH_X_OFFSET_PX + edge.toLane * LANE_WIDTH_PX;
    const fromY = edge.fromRow * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
    const toY = edge.toRow * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
    const midY = fromY + (toY - fromY) / 2;

    const path = document.createElementNS(SVG_NAMESPACE, 'path');
    path.setAttribute(
      'd',
      fromX === toX
        ? `M ${fromX} ${fromY} L ${toX} ${toY}`
        : `M ${fromX} ${fromY} C ${fromX} ${midY}, ${toX} ${midY}, ${toX} ${toY}`,
    );
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', LANE_COLORS[edge.colorIndex % LANE_COLORS.length]);
    path.setAttribute('stroke-width', '2');
    graphCanvas.appendChild(path);
  }

  for (let row = visibleStart; row < visibleEnd; row += 1) {
    const node = layout.nodes[row];
    if (!node) {
      continue;
    }
    const x = GRAPH_X_OFFSET_PX + node.lane * LANE_WIDTH_PX;
    const y = node.row * ROW_HEIGHT_PX + ROW_HEIGHT_PX / 2;
    const dot = document.createElementNS(SVG_NAMESPACE, 'circle');
    const isHead = node.commit.refs.some((ref) => ref.isHeadTarget);
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('r', isHead ? '5' : '4');
    dot.setAttribute('fill', LANE_COLORS[node.lane % LANE_COLORS.length]);
    dot.setAttribute('stroke', isHead ? '#f8fafc' : '#1b1e25');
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
