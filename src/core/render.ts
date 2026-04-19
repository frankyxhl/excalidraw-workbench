// Pure renderer: DiagramSpec + (current scene | null) → ExcalidrawFile.
//
// Implements:
//   - Stable IDs (D17) via stable-id.ts
//   - Upsert / replace / deletions (D16)
//   - Auto-layout via dagre (D19) honoring explicit positions as hard constraints
//   - Validation (spec-schema.ts) — throws on duplicate IDs or unknown edge endpoints

import {
  validateSpec,
  validateEdgeReferences,
  type DiagramSpec,
  type EdgeSpec,
  type ExcalidrawElementBase,
  type ExcalidrawFile,
  type NodeSpec,
} from './spec-schema.js';
import {
  layout,
  DEFAULT_NODE_WIDTH,
  DEFAULT_NODE_HEIGHT,
} from './layout-dagre.js';
import {
  boundTextId,
  edgeIdWithCollisionSuffix,
  nodeElementId,
} from './stable-id.js';

const DEFAULT_FONT_SIZE = 20;
const DEFAULT_FONT_FAMILY = 1; // Excalidraw "Virgil" by convention

interface RenderContext {
  rngSeedCounter: number;
}

function nextSeed(ctx: RenderContext): number {
  ctx.rngSeedCounter += 1;
  return (ctx.rngSeedCounter * 1_000_003) % 2_147_483_647;
}

function baseDefaults(ctx: RenderContext) {
  return {
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    angle: 0,
    seed: nextSeed(ctx),
    version: 1,
    versionNonce: nextSeed(ctx),
    isDeleted: false,
    groupIds: [] as string[],
    frameId: null as string | null,
    roundness: null as null | { type: number; value?: number },
    boundElements: [] as Array<{ id: string; type: string }>,
    updated: 1,
    link: null as string | null,
    locked: false,
  };
}

function makeNodeElement(
  node: NodeSpec,
  pos: { x: number; y: number; width: number; height: number },
  textChildId: string | null,
  incidentArrows: string[],
  ctx: RenderContext,
): ExcalidrawElementBase {
  const type = node.type ?? 'rectangle';
  const id = nodeElementId(node.id);
  const base = baseDefaults(ctx);
  // Fix #3: Include arrow bindings in boundElements
  const boundElements: Array<{ id: string; type: string }> = [];
  if (textChildId) {
    boundElements.push({ id: textChildId, type: 'text' });
  }
  for (const arrowId of incidentArrows) {
    boundElements.push({ id: arrowId, type: 'arrow' });
  }
  const element: ExcalidrawElementBase = {
    id,
    type,
    x: pos.x,
    y: pos.y,
    width: pos.width,
    height: pos.height,
    ...base,
    boundElements,
  };
  return element;
}

function makeBoundTextElement(
  node: NodeSpec,
  pos: { x: number; y: number; width: number; height: number },
  ctx: RenderContext,
): ExcalidrawElementBase {
  const id = boundTextId(node.id);
  const base = baseDefaults(ctx);
  return {
    id,
    type: 'text',
    x: pos.x,
    y: pos.y,
    width: pos.width,
    height: pos.height,
    ...base,
    text: node.label,
    fontSize: DEFAULT_FONT_SIZE,
    fontFamily: DEFAULT_FONT_FAMILY,
    textAlign: 'center',
    verticalAlign: 'middle',
    baseline: Math.round(pos.height * 0.7),
    containerId: nodeElementId(node.id),
    originalText: node.label,
    autoResize: true,
    lineHeight: 1.25,
  };
}

function makeStandaloneTextElement(
  node: NodeSpec,
  pos: { x: number; y: number; width: number; height: number },
  incidentArrows: string[],
  ctx: RenderContext,
): ExcalidrawElementBase {
  const id = nodeElementId(node.id);
  const base = baseDefaults(ctx);
  // Fix #3: Standalone text nodes can also be edge endpoints
  const boundElements: Array<{ id: string; type: string }> = [];
  for (const arrowId of incidentArrows) {
    boundElements.push({ id: arrowId, type: 'arrow' });
  }
  return {
    id,
    type: 'text',
    x: pos.x,
    y: pos.y,
    width: pos.width,
    height: pos.height,
    ...base,
    boundElements,
    text: node.label,
    fontSize: DEFAULT_FONT_SIZE,
    fontFamily: DEFAULT_FONT_FAMILY,
    textAlign: 'left',
    verticalAlign: 'top',
    baseline: Math.round(pos.height * 0.7),
    containerId: null,
    originalText: node.label,
    autoResize: true,
    lineHeight: 1.25,
  };
}

function makeEdgeElement(
  edge: EdgeSpec,
  id: string,
  fromBox: { x: number; y: number; width: number; height: number },
  toBox: { x: number; y: number; width: number; height: number },
  ctx: RenderContext,
): ExcalidrawElementBase {
  const startCenter = {
    x: fromBox.x + fromBox.width / 2,
    y: fromBox.y + fromBox.height / 2,
  };
  const endCenter = {
    x: toBox.x + toBox.width / 2,
    y: toBox.y + toBox.height / 2,
  };
  // origin at start center; second point relative to it
  const dx = endCenter.x - startCenter.x;
  const dy = endCenter.y - startCenter.y;
  const base = baseDefaults(ctx);
  const type = edge.type ?? 'arrow';
  return {
    id,
    type,
    x: startCenter.x,
    y: startCenter.y,
    width: Math.abs(dx),
    height: Math.abs(dy),
    ...base,
    points: [
      [0, 0],
      [dx, dy],
    ],
    lastCommittedPoint: null,
    startArrowhead: null,
    endArrowhead: type === 'arrow' ? 'arrow' : null,
    startBinding: { elementId: nodeElementId(edge.from), focus: 0, gap: 1 },
    endBinding: { elementId: nodeElementId(edge.to), focus: 0, gap: 1 },
  };
}

// Fix #4: Create label text element for edge labels
function makeEdgeLabelTextElement(
  label: string,
  textId: string,
  edgeId: string,
  midPoint: { x: number; y: number },
  ctx: RenderContext,
): ExcalidrawElementBase {
  const base = baseDefaults(ctx);
  // Approximate text box size - Excalidraw will recompute anyway
  const width = 100;
  const height = 25;
  return {
    id: textId,
    type: 'text',
    x: midPoint.x - width / 2,
    y: midPoint.y - height / 2,
    width,
    height,
    ...base,
    text: label,
    fontSize: DEFAULT_FONT_SIZE,
    fontFamily: DEFAULT_FONT_FAMILY,
    textAlign: 'center',
    verticalAlign: 'middle',
    baseline: Math.round(height * 0.7),
    containerId: edgeId,
    originalText: label,
    autoResize: true,
    lineHeight: 1.25,
  };
}

export interface RenderSpecResult {
  file: ExcalidrawFile;
  specProducedIds: Set<string>;
}

/**
 * Public API with metadata. Pass `currentScene = null` for a fresh render.
 * Returns the next ExcalidrawFile plus the set of element IDs produced by the spec.
 */
export function renderSpecWithMeta(
  rawSpec: DiagramSpec,
  currentScene: ExcalidrawFile | null,
): RenderSpecResult {
  const spec = validateSpec(rawSpec);
  const mode = spec.mode ?? 'upsert';
  const direction = spec.direction ?? 'LR';

  // Build the keep-set from the existing scene (upsert only).
  const existingElements: ExcalidrawElementBase[] =
    mode === 'replace' || !currentScene ? [] : [...currentScene.elements];
  const existingIds = new Set(existingElements.map(e => e.id));

  validateEdgeReferences(spec, existingIds);

  // Fix #2: Promote carry-over positions for nodes without explicit hints.
  // When a spec node lacks any positional hint AND the same id already exists
  // in currentScene with explicit numeric x/y that appears to be user-set
  // (non-trivial position, not near origin), treat it as a hard anchor.
  // This preserves "user-moved" positions while allowing dagre to re-layout
  // elements that appear to be at auto-layout defaults (near origin).
  let nodesForLayout = spec.nodes;
  if (mode === 'upsert' && currentScene) {
    const existingById = new Map(currentScene.elements.map(e => [e.id, e]));
    nodesForLayout = spec.nodes.map(n => {
      const hasHint = typeof n.x === 'number' || typeof n.y === 'number'
                   || typeof n.row === 'number' || typeof n.column === 'number';
      if (hasHint) return n;
      const existing = existingById.get(nodeElementId(n.id));
      // Only preserve "non-trivial" positions (likely user-moved, not initial layout near origin)
      if (existing
          && typeof existing.x === 'number' && Number.isFinite(existing.x)
          && typeof existing.y === 'number' && Number.isFinite(existing.y)
          && (existing.x > 50 || existing.y > 50)) {
        const out: NodeSpec = { ...n, x: existing.x, y: existing.y };
        if (typeof existing.width === 'number' && Number.isFinite(existing.width)) out.width = existing.width;
        if (typeof existing.height === 'number' && Number.isFinite(existing.height)) out.height = existing.height;
        return out;
      }
      return n;
    });
  }

  // Run layout for spec nodes (using potentially-decorated nodes).
  const positions = layout(nodesForLayout, spec.edges ?? [], direction);

  // We need positions for edges that reference *existing* elements as well,
  // so harvest those from the existing scene.
  const allBoxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const [id, p] of positions) allBoxes.set(id, p);
  for (const el of existingElements) {
    if (
      el.type === 'rectangle' ||
      el.type === 'ellipse' ||
      el.type === 'diamond' ||
      el.type === 'text'
    ) {
      const w =
        typeof el.width === 'number' && Number.isFinite(el.width)
          ? el.width
          : DEFAULT_NODE_WIDTH;
      const h =
        typeof el.height === 'number' && Number.isFinite(el.height)
          ? el.height
          : DEFAULT_NODE_HEIGHT;
      const x = typeof el.x === 'number' ? el.x : 0;
      const y = typeof el.y === 'number' ? el.y : 0;
      if (!allBoxes.has(el.id)) {
        allBoxes.set(el.id, { x, y, width: w, height: h });
      }
    }
  }

  const ctx: RenderContext = { rngSeedCounter: 0 };

  // Fix #3 & #4: Pre-compute edge IDs and build incident arrows map
  interface EdgeInfo { id: string; from: string; to: string; edge: EdgeSpec }
  const edgeInfos: EdgeInfo[] = [];
  const incidentArrowsByNodeId = new Map<string, string[]>();

  if (spec.edges) {
    const usedEdgeIds = new Set<string>();
    // Pre-seed with any existing edge IDs that we'll keep so suffixes increment correctly
    for (const el of existingElements) {
      if (el.type === 'arrow' || el.type === 'line') {
        usedEdgeIds.add(el.id);
      }
    }
    for (const edge of spec.edges) {
      const id = edgeIdWithCollisionSuffix(edge.from, edge.to, usedEdgeIds);
      usedEdgeIds.add(id);
      edgeInfos.push({ id, from: edge.from, to: edge.to, edge });

      // Track incident arrows for Fix #3
      const fromElId = nodeElementId(edge.from);
      const toElId = nodeElementId(edge.to);
      if (!incidentArrowsByNodeId.has(fromElId)) incidentArrowsByNodeId.set(fromElId, []);
      if (!incidentArrowsByNodeId.has(toElId)) incidentArrowsByNodeId.set(toElId, []);
      incidentArrowsByNodeId.get(fromElId)!.push(id);
      incidentArrowsByNodeId.get(toElId)!.push(id);
    }
  }

  // Compute new spec elements
  const newElements: ExcalidrawElementBase[] = [];
  const newElementIds = new Set<string>();

  // Build node elements with arrow bindings (Fix #3)
  for (const node of nodesForLayout) {
    const pos = positions.get(node.id);
    if (!pos) continue;
    const type = node.type ?? 'rectangle';
    const nodeId = nodeElementId(node.id);
    const incidentArrows = incidentArrowsByNodeId.get(nodeId) ?? [];
    if (type === 'text') {
      const el = makeStandaloneTextElement(node, pos, incidentArrows, ctx);
      newElements.push(el);
      newElementIds.add(el.id);
    } else {
      const textChild = makeBoundTextElement(node, pos, ctx);
      const containerEl = makeNodeElement(node, pos, textChild.id, incidentArrows, ctx);
      newElements.push(containerEl);
      newElementIds.add(containerEl.id);
      newElements.push(textChild);
      newElementIds.add(textChild.id);
    }
  }

  // Build edge elements with labels (Fix #4)
  for (const { id, from, to, edge } of edgeInfos) {
    const fromBox = allBoxes.get(from);
    const toBox = allBoxes.get(to);
    if (!fromBox || !toBox) continue;

    const edgeEl = makeEdgeElement(edge, id, fromBox, toBox, ctx);

    // Fix #4: Handle edge labels
    if (typeof edge.label === 'string' && edge.label.length > 0) {
      const labelTextId = `text:${id}`;
      const fromCenter = { x: fromBox.x + fromBox.width / 2, y: fromBox.y + fromBox.height / 2 };
      const toCenter = { x: toBox.x + toBox.width / 2, y: toBox.y + toBox.height / 2 };
      const midPoint = { x: (fromCenter.x + toCenter.x) / 2, y: (fromCenter.y + toCenter.y) / 2 };
      const labelEl = makeEdgeLabelTextElement(edge.label, labelTextId, id, midPoint, ctx);
      newElements.push(labelEl);
      newElementIds.add(labelTextId);

      // Add bound text reference to the arrow
      const boundElements = (edgeEl.boundElements as Array<{ id: string; type: string }>) ?? [];
      boundElements.push({ id: labelTextId, type: 'text' });
      edgeEl.boundElements = boundElements;
    }

    newElements.push(edgeEl);
    newElementIds.add(edgeEl.id);
  }

  // Merge: upsert by stable ID; preserve existing elements not in new set
  // unless explicitly listed in deletions[].
  const deletions = new Set<string>(spec.deletions ?? []);
  const merged: ExcalidrawElementBase[] = [];
  const seen = new Set<string>();

  if (mode === 'upsert') {
    // First pass: preserve order of existing elements that are NOT being replaced or deleted.
    for (const el of existingElements) {
      if (deletions.has(el.id)) continue;
      if (newElementIds.has(el.id)) {
        // Will be re-emitted from spec
        continue;
      }
      // Fix #3: Append new arrow bindings to carry-over elements
      let mergedEl = el;
      const incidentArrows = incidentArrowsByNodeId.get(el.id);
      if (incidentArrows && incidentArrows.length > 0) {
        const existingBoundElements = (el.boundElements as Array<{ id: string; type: string }>) ?? [];
        const existingKeys = new Set(existingBoundElements.map(b => `${b.id}:${b.type}`));
        const newBoundElements = [...existingBoundElements];
        for (const arrowId of incidentArrows) {
          const key = `${arrowId}:arrow`;
          if (!existingKeys.has(key)) {
            newBoundElements.push({ id: arrowId, type: 'arrow' });
          }
        }
        mergedEl = { ...el, boundElements: newBoundElements };
      }
      merged.push(mergedEl);
      seen.add(el.id);
    }
  }
  // Then append new spec elements.
  for (const el of newElements) {
    if (deletions.has(el.id)) continue;
    if (seen.has(el.id)) continue;
    merged.push(el);
    seen.add(el.id);
  }

  const next: ExcalidrawFile = {
    type: 'excalidraw',
    version: 2,
    source: 'excalidraw-local-skill',
    elements: merged,
    appState: {
      viewBackgroundColor:
        currentScene?.appState?.viewBackgroundColor ?? '#ffffff',
    },
    files: currentScene?.files ?? {},
  };
  return { file: next, specProducedIds: newElementIds };
}

/**
 * Public API. Pass `currentScene = null` for a fresh render.
 * Returns the next ExcalidrawFile to write.
 */
export function renderSpec(
  rawSpec: DiagramSpec,
  currentScene: ExcalidrawFile | null,
): ExcalidrawFile {
  return renderSpecWithMeta(rawSpec, currentScene).file;
}
