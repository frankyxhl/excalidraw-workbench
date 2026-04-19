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
  ctx: RenderContext,
): ExcalidrawElementBase {
  const type = node.type ?? 'rectangle';
  const id = nodeElementId(node.id);
  const base = baseDefaults(ctx);
  const boundElements = textChildId
    ? [{ id: textChildId, type: 'text' }]
    : [];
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
  ctx: RenderContext,
): ExcalidrawElementBase {
  const id = nodeElementId(node.id);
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

/**
 * Public API. Pass `currentScene = null` for a fresh render.
 * Returns the next ExcalidrawFile to write.
 */
export function renderSpec(
  rawSpec: DiagramSpec,
  currentScene: ExcalidrawFile | null,
): ExcalidrawFile {
  const spec = validateSpec(rawSpec);
  const mode = spec.mode ?? 'upsert';
  const direction = spec.direction ?? 'LR';

  // Build the keep-set from the existing scene (upsert only).
  const existingElements: ExcalidrawElementBase[] =
    mode === 'replace' || !currentScene ? [] : [...currentScene.elements];
  const existingIds = new Set(existingElements.map(e => e.id));

  validateEdgeReferences(spec, existingIds);

  // Run layout for spec nodes.
  const positions = layout(spec.nodes, spec.edges ?? [], direction);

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

  // Compute new spec elements
  const newElements: ExcalidrawElementBase[] = [];
  const newElementIds = new Set<string>();

  for (const node of spec.nodes) {
    const pos = positions.get(node.id);
    if (!pos) continue;
    const type = node.type ?? 'rectangle';
    if (type === 'text') {
      const el = makeStandaloneTextElement(node, pos, ctx);
      newElements.push(el);
      newElementIds.add(el.id);
    } else {
      const textChild = makeBoundTextElement(node, pos, ctx);
      const containerEl = makeNodeElement(node, pos, textChild.id, ctx);
      newElements.push(containerEl);
      newElementIds.add(containerEl.id);
      newElements.push(textChild);
      newElementIds.add(textChild.id);
    }
  }

  // Edges: assign IDs honoring collision suffix policy
  if (spec.edges) {
    const usedEdgeIds = new Set<string>();
    // Pre-seed with any existing edge IDs that we'll keep so suffixes increment correctly
    for (const el of existingElements) {
      if (el.type === 'arrow' || el.type === 'line') {
        usedEdgeIds.add(el.id);
      }
    }
    for (const edge of spec.edges) {
      // For edge IDs we want "the same `from`/`to` always reuses the same canonical base ID"
      // when we're upserting that exact edge. So if the canonical base ID already exists
      // among the existing elements, that's fine — our merge step will replace it.
      // Collisions only matter when *multiple* spec edges share `from`/`to`.
      const id = edgeIdWithCollisionSuffix(edge.from, edge.to, usedEdgeIds);
      usedEdgeIds.add(id);
      const fromBox = allBoxes.get(edge.from);
      const toBox = allBoxes.get(edge.to);
      if (!fromBox || !toBox) continue;
      const el = makeEdgeElement(edge, id, fromBox, toBox, ctx);
      newElements.push(el);
      newElementIds.add(el.id);
    }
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
      merged.push(el);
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
  return next;
}
