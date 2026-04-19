// Pure summarizer: scene file → human/JSON summary string.
//
// Section structure (text mode), per CONTRACTS.md §4.2:
//   1. Scene file: <path>
//   2. Updated at: <mtime ISO>
//   3. Total elements: <N>  (followed by per-type breakdown)
//   4. Nodes: list of <id> [type] "<label>" @ (x,y) <w>x<h>
//   5. Edges: list of <from> -[<label>]-> <to>
//   6. Text-only elements: list of <id> "<text>"
//
// Truncation (PRD §15.2): if total > maxElements, prepend a notice and
// emit only counts + first N nodes/edges.

import { existsSync, readFileSync, statSync } from 'node:fs';

import type { ExcalidrawFile, ExcalidrawElementBase } from './spec-schema.js';

export interface SummarizeOptions {
  json: boolean;
  maxElements: number;
}

interface NodeRow {
  id: string;
  type: string;
  label: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface EdgeRow {
  id: string;
  from: string | null;
  to: string | null;
  label: string | null;
}

interface TextRow {
  id: string;
  text: string;
}

interface JsonSummary {
  path: string;
  mtime: string;
  totals: { total: number; byType: Record<string, number> };
  nodes: NodeRow[];
  edges: EdgeRow[];
  texts: TextRow[];
  truncated: boolean;
}

const NODE_TYPES = new Set(['rectangle', 'ellipse', 'diamond']);
const EDGE_TYPES = new Set(['arrow', 'line']);

function getString(o: Record<string, unknown>, k: string): string | null {
  const v = o[k];
  return typeof v === 'string' ? v : null;
}

function getNum(o: Record<string, unknown>, k: string, fallback = 0): number {
  const v = o[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function findBoundLabel(
  el: ExcalidrawElementBase,
  texts: ExcalidrawElementBase[],
): string | null {
  // First try: text element with containerId === el.id
  for (const t of texts) {
    const cid = getString(t as unknown as Record<string, unknown>, 'containerId');
    if (cid === el.id) {
      const txt = getString(t as unknown as Record<string, unknown>, 'text');
      if (txt) return txt;
    }
  }
  // Fallback: an element with id `text:<el.id>`
  const probe = `text:${el.id}`;
  for (const t of texts) {
    if (t.id === probe) {
      const txt = getString(t as unknown as Record<string, unknown>, 'text');
      if (txt) return txt;
    }
  }
  return null;
}

function endpointId(
  el: ExcalidrawElementBase,
  key: 'startBinding' | 'endBinding',
): string | null {
  const v = (el as unknown as Record<string, unknown>)[key];
  if (v && typeof v === 'object') {
    const eid = (v as Record<string, unknown>).elementId;
    if (typeof eid === 'string') return eid;
  }
  return null;
}

export async function summarizeScene(
  scenePath: string,
  opts: SummarizeOptions,
): Promise<string> {
  if (!existsSync(scenePath)) {
    const err = new Error(`Scene file not found: ${scenePath}`);
    (err as Error & { code?: string }).code = 'ENOENT';
    throw err;
  }
  const raw = readFileSync(scenePath, 'utf8');
  let parsed: ExcalidrawFile;
  try {
    parsed = JSON.parse(raw) as ExcalidrawFile;
  } catch (e) {
    const err = new Error(`Failed to parse scene JSON: ${(e as Error).message}`);
    (err as Error & { code?: string }).code = 'EPARSE';
    throw err;
  }
  const stat = statSync(scenePath);
  const mtime = stat.mtime.toISOString();
  const elements = Array.isArray(parsed.elements) ? parsed.elements : [];
  const total = elements.length;

  // Per-type counts
  const byType: Record<string, number> = {};
  for (const el of elements) {
    const t = typeof el.type === 'string' ? el.type : 'unknown';
    byType[t] = (byType[t] ?? 0) + 1;
  }

  const truncated = total > opts.maxElements;
  const limit = truncated ? opts.maxElements : total;

  // Partition elements
  const textElements: ExcalidrawElementBase[] = elements.filter(
    e => e.type === 'text',
  );
  const nodeElements: ExcalidrawElementBase[] = elements.filter(e =>
    NODE_TYPES.has(e.type),
  );
  const edgeElements: ExcalidrawElementBase[] = elements.filter(e =>
    EDGE_TYPES.has(e.type),
  );

  const nodes: NodeRow[] = nodeElements.slice(0, limit).map(el => ({
    id: el.id,
    type: el.type,
    label: findBoundLabel(el, textElements),
    x: getNum(el as unknown as Record<string, unknown>, 'x'),
    y: getNum(el as unknown as Record<string, unknown>, 'y'),
    width: getNum(el as unknown as Record<string, unknown>, 'width'),
    height: getNum(el as unknown as Record<string, unknown>, 'height'),
  }));

  const edges: EdgeRow[] = edgeElements.slice(0, limit).map(el => ({
    id: el.id,
    from: endpointId(el, 'startBinding'),
    to: endpointId(el, 'endBinding'),
    label:
      getString(el as unknown as Record<string, unknown>, 'text') ||
      findBoundLabel(el, textElements),
  }));

  // text-only: text elements that are NOT bound to a known node container
  const nodeIds = new Set(nodeElements.map(n => n.id));
  const texts: TextRow[] = textElements
    .filter(t => {
      const cid = getString(t as unknown as Record<string, unknown>, 'containerId');
      return !(cid && nodeIds.has(cid));
    })
    .slice(0, limit)
    .map(t => ({
      id: t.id,
      text: getString(t as unknown as Record<string, unknown>, 'text') ?? '',
    }));

  if (opts.json) {
    const payload: JsonSummary = {
      path: scenePath,
      mtime,
      totals: { total, byType },
      nodes,
      edges,
      texts,
      truncated,
    };
    return JSON.stringify(payload, null, 2);
  }

  const lines: string[] = [];
  if (truncated) {
    lines.push(
      `... (truncated, showing first ${opts.maxElements} of ${total}; use --json for full dump)`,
    );
  }
  lines.push(`Scene file: ${scenePath}`);
  lines.push(`Updated at: ${mtime}`);
  lines.push(`Total elements: ${total}`);
  lines.push('Breakdown by type:');
  for (const [t, c] of Object.entries(byType)) {
    lines.push(`  - ${t}: ${c}`);
  }
  lines.push('');
  lines.push('Nodes:');
  if (nodes.length === 0) {
    lines.push('  (none)');
  } else {
    for (const n of nodes) {
      const label = n.label !== null ? `"${n.label}"` : '(no label)';
      lines.push(
        `  - ${n.id} [${n.type}] ${label} @ (${n.x},${n.y}) ${n.width}x${n.height}`,
      );
    }
  }
  lines.push('');
  lines.push('Edges:');
  if (edges.length === 0) {
    lines.push('  (none)');
  } else {
    for (const e of edges) {
      const lbl = e.label ? `[${e.label}]` : '[]';
      lines.push(`  - ${e.from ?? '?'} -${lbl}-> ${e.to ?? '?'}`);
    }
  }
  lines.push('');
  lines.push('Text-only elements:');
  if (texts.length === 0) {
    lines.push('  (none)');
  } else {
    for (const t of texts) {
      lines.push(`  - ${t.id} "${t.text}"`);
    }
  }

  return lines.join('\n');
}
