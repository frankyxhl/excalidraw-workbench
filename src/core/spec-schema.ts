// DiagramSpec runtime types + manual validator (no extra deps).
// Also re-exports the Excalidraw file shape used across the codebase.

export type Direction = 'LR' | 'TB';
export type SpecMode = 'upsert' | 'replace';
export type NodeType = 'rectangle' | 'ellipse' | 'diamond' | 'text';
export type EdgeType = 'arrow' | 'line';

export interface NodeSpec {
  id: string;
  label: string;
  type?: NodeType;
  x?: number;
  y?: number;
  row?: number;
  column?: number;
  width?: number;
  height?: number;
  style?: Record<string, unknown>;
}

export interface EdgeSpec {
  from: string;
  to: string;
  label?: string;
  type?: EdgeType;
  style?: Record<string, unknown>;
}

export interface DiagramSpec {
  title?: string;
  direction?: Direction;
  mode?: SpecMode;
  deletions?: string[];
  nodes: NodeSpec[];
  edges?: EdgeSpec[];
}

// --- Excalidraw output shape -------------------------------------------------

export interface ExcalidrawElementBase {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  [key: string]: unknown;
}

export interface ExcalidrawAppState {
  viewBackgroundColor: string;
  [key: string]: unknown;
}

export interface ExcalidrawFile {
  type: 'excalidraw';
  version: number;
  source: string;
  elements: ExcalidrawElementBase[];
  appState: ExcalidrawAppState;
  files: Record<string, unknown>;
}

// --- Validation --------------------------------------------------------------

export class SpecValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpecValidationError';
  }
}

export class SpecParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpecParseError';
  }
}

const VALID_NODE_TYPES: ReadonlySet<string> = new Set([
  'rectangle',
  'ellipse',
  'diamond',
  'text',
]);

const VALID_EDGE_TYPES: ReadonlySet<string> = new Set(['arrow', 'line']);
const VALID_DIRECTIONS: ReadonlySet<string> = new Set(['LR', 'TB']);
const VALID_MODES: ReadonlySet<string> = new Set(['upsert', 'replace']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Validates that `raw` matches the DiagramSpec contract.
 * Throws SpecValidationError on any structural issue.
 * Edge from/to existence checks are split out (see `validateEdgeReferences`)
 * because they may need to consult an existing scene in upsert mode.
 */
export function validateSpec(raw: unknown): DiagramSpec {
  if (!isPlainObject(raw)) {
    throw new SpecValidationError('Spec must be a JSON object');
  }

  if (raw.title !== undefined && typeof raw.title !== 'string') {
    throw new SpecValidationError('Field "title" must be a string when present');
  }

  if (raw.direction !== undefined) {
    if (typeof raw.direction !== 'string' || !VALID_DIRECTIONS.has(raw.direction)) {
      throw new SpecValidationError('Field "direction" must be "LR" or "TB"');
    }
  }

  if (raw.mode !== undefined) {
    if (typeof raw.mode !== 'string' || !VALID_MODES.has(raw.mode)) {
      throw new SpecValidationError('Field "mode" must be "upsert" or "replace"');
    }
  }

  if (raw.deletions !== undefined) {
    if (!Array.isArray(raw.deletions) || !raw.deletions.every(d => typeof d === 'string')) {
      throw new SpecValidationError('Field "deletions" must be an array of strings');
    }
  }

  if (!Array.isArray(raw.nodes)) {
    throw new SpecValidationError('Field "nodes" is required and must be an array');
  }

  const nodes: NodeSpec[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.nodes.length; i += 1) {
    const n = raw.nodes[i];
    if (!isPlainObject(n)) {
      throw new SpecValidationError(`nodes[${i}] must be an object`);
    }
    if (typeof n.id !== 'string' || n.id.length === 0) {
      throw new SpecValidationError(`nodes[${i}].id is required and must be a non-empty string`);
    }
    if (seenIds.has(n.id)) {
      throw new SpecValidationError(`Duplicate node id: "${n.id}"`);
    }
    seenIds.add(n.id);
    if (typeof n.label !== 'string') {
      throw new SpecValidationError(`nodes[${i}].label is required and must be a string`);
    }
    if (n.type !== undefined && (typeof n.type !== 'string' || !VALID_NODE_TYPES.has(n.type))) {
      throw new SpecValidationError(
        `nodes[${i}].type must be one of rectangle|ellipse|diamond|text`,
      );
    }
    for (const k of ['x', 'y', 'row', 'column', 'width', 'height'] as const) {
      const v = (n as Record<string, unknown>)[k];
      if (v !== undefined && typeof v !== 'number') {
        throw new SpecValidationError(`nodes[${i}].${k} must be a number when present`);
      }
    }
    const node: NodeSpec = {
      id: n.id,
      label: n.label,
    };
    if (n.type !== undefined) node.type = n.type as NodeType;
    if (typeof n.x === 'number') node.x = n.x;
    if (typeof n.y === 'number') node.y = n.y;
    if (typeof n.row === 'number') node.row = n.row;
    if (typeof n.column === 'number') node.column = n.column;
    if (typeof n.width === 'number') node.width = n.width;
    if (typeof n.height === 'number') node.height = n.height;
    if (isPlainObject(n.style)) node.style = n.style;
    nodes.push(node);
  }

  const edges: EdgeSpec[] = [];
  if (raw.edges !== undefined) {
    if (!Array.isArray(raw.edges)) {
      throw new SpecValidationError('Field "edges" must be an array when present');
    }
    for (let i = 0; i < raw.edges.length; i += 1) {
      const e = raw.edges[i];
      if (!isPlainObject(e)) {
        throw new SpecValidationError(`edges[${i}] must be an object`);
      }
      if (typeof e.from !== 'string' || e.from.length === 0) {
        throw new SpecValidationError(`edges[${i}].from is required and must be a non-empty string`);
      }
      if (typeof e.to !== 'string' || e.to.length === 0) {
        throw new SpecValidationError(`edges[${i}].to is required and must be a non-empty string`);
      }
      if (e.label !== undefined && typeof e.label !== 'string') {
        throw new SpecValidationError(`edges[${i}].label must be a string when present`);
      }
      if (e.type !== undefined && (typeof e.type !== 'string' || !VALID_EDGE_TYPES.has(e.type))) {
        throw new SpecValidationError(`edges[${i}].type must be "arrow" or "line"`);
      }
      const edge: EdgeSpec = { from: e.from, to: e.to };
      if (typeof e.label === 'string') edge.label = e.label;
      if (e.type !== undefined) edge.type = e.type as EdgeType;
      if (isPlainObject(e.style)) edge.style = e.style;
      edges.push(edge);
    }
  }

  const spec: DiagramSpec = { nodes };
  if (typeof raw.title === 'string') spec.title = raw.title;
  if (raw.direction !== undefined) spec.direction = raw.direction as Direction;
  if (raw.mode !== undefined) spec.mode = raw.mode as SpecMode;
  if (Array.isArray(raw.deletions)) spec.deletions = raw.deletions as string[];
  if (edges.length > 0) spec.edges = edges;
  return spec;
}

/**
 * Validate that every edge's from/to references a node id known either
 * within the spec or among the existing scene element IDs (upsert mode).
 */
export function validateEdgeReferences(
  spec: DiagramSpec,
  existingIds: ReadonlySet<string>,
): void {
  if (!spec.edges) return;
  const knownNodeIds = new Set<string>(spec.nodes.map(n => n.id));
  for (const id of existingIds) knownNodeIds.add(id);
  for (let i = 0; i < spec.edges.length; i += 1) {
    const e = spec.edges[i]!;
    if (!knownNodeIds.has(e.from)) {
      throw new SpecValidationError(
        `edges[${i}] references unknown/missing source node "${e.from}"`,
      );
    }
    if (!knownNodeIds.has(e.to)) {
      throw new SpecValidationError(
        `edges[${i}] references unknown/missing target node "${e.to}"`,
      );
    }
  }
}
