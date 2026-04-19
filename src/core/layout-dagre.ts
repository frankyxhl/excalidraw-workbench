// Auto-layout via @dagrejs/dagre (D19).
//
// Contract:
//   layout(nodes, edges, direction) → Map<nodeId, {x,y,width,height}>
//   Nodes carrying explicit `x`+`y` (or `row`+`column`) anchor the graph;
//   dagre only places the remaining nodes.
//   `row`/`column` are converted to absolute x/y using a default cell size
//   (200 wide × 120 tall) before layout.

import dagre from '@dagrejs/dagre';

import type { Direction, NodeSpec, EdgeSpec } from './spec-schema.js';

export interface LayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_NODE_WIDTH = 160;
export const DEFAULT_NODE_HEIGHT = 60;
export const GRID_CELL_WIDTH = 200;
export const GRID_CELL_HEIGHT = 120;

function nodeSize(node: NodeSpec): { width: number; height: number } {
  const width = typeof node.width === 'number' ? node.width : DEFAULT_NODE_WIDTH;
  const height = typeof node.height === 'number' ? node.height : DEFAULT_NODE_HEIGHT;
  return { width, height };
}

function explicitPosition(node: NodeSpec): { x: number; y: number } | null {
  if (typeof node.x === 'number' && typeof node.y === 'number') {
    return { x: node.x, y: node.y };
  }
  if (typeof node.row === 'number' && typeof node.column === 'number') {
    return {
      x: node.column * GRID_CELL_WIDTH,
      y: node.row * GRID_CELL_HEIGHT,
    };
  }
  return null;
}

/**
 * Run dagre layout on the given nodes/edges.
 * Returns a map of nodeId → top-left {x, y, width, height}.
 *
 * Nodes with explicit positions are placed first and locked; dagre then
 * positions the remaining nodes in the same coordinate frame.
 */
export function layout(
  nodes: NodeSpec[],
  edges: EdgeSpec[] = [],
  direction: Direction = 'LR',
): Map<string, LayoutBox> {
  const positions = new Map<string, LayoutBox>();
  if (nodes.length === 0) return positions;

  // 1. Lock anchored nodes.
  const anchored = new Map<string, LayoutBox>();
  for (const n of nodes) {
    const pos = explicitPosition(n);
    if (pos) {
      const { width, height } = nodeSize(n);
      anchored.set(n.id, { x: pos.x, y: pos.y, width, height });
    }
  }

  // 2. Lay out the entire graph with dagre to get relative positions
  //    for the unanchored nodes.
  const g = new dagre.graphlib.Graph({ multigraph: true, directed: true });
  g.setGraph({
    rankdir: direction,
    nodesep: 60,
    ranksep: 100,
    marginx: 20,
    marginy: 20,
  });
  g.setDefaultEdgeLabel(() => ({}));

  for (const n of nodes) {
    const { width, height } = nodeSize(n);
    g.setNode(n.id, { width, height });
  }
  let edgeNameCounter = 0;
  for (const e of edges) {
    edgeNameCounter += 1;
    g.setEdge(e.from, e.to, {}, `e${edgeNameCounter}`);
  }
  dagre.layout(g);

  // 3. Build the final coordinate frame.
  //    If any node is anchored, translate dagre output so that the first
  //    anchored node's dagre position lands on its anchored position.
  const dagreCenters = new Map<string, { x: number; y: number; w: number; h: number }>();
  for (const id of g.nodes()) {
    const v = g.node(id);
    if (v && typeof v.x === 'number' && typeof v.y === 'number') {
      dagreCenters.set(id, { x: v.x, y: v.y, w: v.width, h: v.height });
    }
  }

  let dx = 0;
  let dy = 0;
  if (anchored.size > 0) {
    const [firstId] = anchored.keys();
    if (firstId !== undefined) {
      const a = anchored.get(firstId)!;
      const d = dagreCenters.get(firstId);
      if (d) {
        // dagre returns center-of-node coords; convert to top-left and align.
        const dagreTopLeftX = d.x - d.w / 2;
        const dagreTopLeftY = d.y - d.h / 2;
        dx = a.x - dagreTopLeftX;
        dy = a.y - dagreTopLeftY;
      }
    }
  }

  for (const n of nodes) {
    if (anchored.has(n.id)) {
      positions.set(n.id, anchored.get(n.id)!);
      continue;
    }
    const d = dagreCenters.get(n.id);
    const { width, height } = nodeSize(n);
    if (!d) {
      // Fallback: place at origin if dagre produced nothing.
      positions.set(n.id, { x: 0, y: 0, width, height });
      continue;
    }
    positions.set(n.id, {
      x: d.x - d.w / 2 + dx,
      y: d.y - d.h / 2 + dy,
      width,
      height,
    });
  }

  return positions;
}
