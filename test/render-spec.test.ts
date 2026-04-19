import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { renderSpec } from '../src/core/render.js';
import type { DiagramSpec, ExcalidrawFile } from '../src/core/spec-schema.js';

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'exc-render-'));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

const minimalSpec: DiagramSpec = {
  title: 'Test',
  direction: 'LR',
  nodes: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
  ],
};

describe('renderSpec — output format', () => {
  it('produces a valid Excalidraw file shape', () => {
    const out = renderSpec(minimalSpec, null);
    expect(out.type).toBe('excalidraw');
    expect(out.version).toBe(2);
    expect(out.source).toBe('excalidraw-local-skill');
    expect(out.appState.viewBackgroundColor).toBe('#ffffff');
    expect(Array.isArray(out.elements)).toBe(true);
    expect(out.files).toEqual({});
  });

  it('renders a node element per spec node', () => {
    const out = renderSpec(minimalSpec, null);
    const nodeIds = out.elements.filter(e => e.type === 'rectangle').map(e => e.id);
    expect(nodeIds).toEqual(expect.arrayContaining(['a', 'b', 'c']));
  });

  it('renders edges as arrow elements with stable IDs', () => {
    const out = renderSpec(minimalSpec, null);
    const arrows = out.elements.filter(e => e.type === 'arrow');
    expect(arrows.map(a => a.id)).toEqual(expect.arrayContaining(['edge:a:b', 'edge:b:c']));
  });

  it('renders bound text labels with text:<node-id> ID', () => {
    const out = renderSpec(minimalSpec, null);
    const texts = out.elements.filter(e => e.type === 'text');
    expect(texts.map(t => t.id)).toEqual(expect.arrayContaining(['text:a', 'text:b', 'text:c']));
  });
});

describe('renderSpec — auto-layout (dagre)', () => {
  it('assigns x/y to all unanchored nodes in LR direction', () => {
    const out = renderSpec(minimalSpec, null);
    const nodes = out.elements.filter(e => e.type === 'rectangle');
    for (const n of nodes) {
      expect(typeof n.x).toBe('number');
      expect(typeof n.y).toBe('number');
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
    // LR layout → x positions monotonically increasing roughly with topological order
    const a = nodes.find(n => n.id === 'a')!;
    const b = nodes.find(n => n.id === 'b')!;
    const c = nodes.find(n => n.id === 'c')!;
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
  });

  it('honors explicit x/y as hard constraints', () => {
    const spec: DiagramSpec = {
      direction: 'LR',
      nodes: [
        { id: 'fixed', label: 'F', x: 999, y: 555 },
        { id: 'auto1', label: 'X' },
        { id: 'auto2', label: 'Y' },
      ],
      edges: [{ from: 'fixed', to: 'auto1' }, { from: 'auto1', to: 'auto2' }],
    };
    const out = renderSpec(spec, null);
    const fixed = out.elements.find(e => e.id === 'fixed')!;
    expect(fixed.x).toBe(999);
    expect(fixed.y).toBe(555);
  });

  it('TB direction stacks nodes vertically', () => {
    const out = renderSpec({ ...minimalSpec, direction: 'TB' }, null);
    const nodes = out.elements.filter(e => e.type === 'rectangle');
    const a = nodes.find(n => n.id === 'a')!;
    const b = nodes.find(n => n.id === 'b')!;
    expect(a.y).toBeLessThan(b.y);
  });
});

describe('renderSpec — upsert / replace (D16)', () => {
  it('upsert default preserves elements not in spec', () => {
    const existing: ExcalidrawFile = {
      type: 'excalidraw',
      version: 2,
      source: 'excalidraw-local-skill',
      elements: [
        // a user-drawn freeform element NOT in the new spec
        { id: 'user-scribble', type: 'rectangle', x: 10, y: 10, width: 50, height: 50 } as any,
      ],
      appState: { viewBackgroundColor: '#ffffff' },
      files: {},
    };
    const out = renderSpec(minimalSpec, existing);
    expect(out.elements.find(e => e.id === 'user-scribble')).toBeDefined();
  });

  it('replace mode discards existing', () => {
    const existing: ExcalidrawFile = {
      type: 'excalidraw',
      version: 2,
      source: 'excalidraw-local-skill',
      elements: [
        { id: 'user-scribble', type: 'rectangle', x: 10, y: 10, width: 50, height: 50 } as any,
      ],
      appState: { viewBackgroundColor: '#ffffff' },
      files: {},
    };
    const out = renderSpec({ ...minimalSpec, mode: 'replace' }, existing);
    expect(out.elements.find(e => e.id === 'user-scribble')).toBeUndefined();
  });

  it('updates existing element in place when ID matches (upsert)', () => {
    const existing: ExcalidrawFile = {
      type: 'excalidraw',
      version: 2,
      source: 'excalidraw-local-skill',
      elements: [
        { id: 'a', type: 'rectangle', x: 1, y: 1, width: 10, height: 10 } as any,
      ],
      appState: { viewBackgroundColor: '#ffffff' },
      files: {},
    };
    const out = renderSpec(minimalSpec, existing);
    const a = out.elements.find(e => e.id === 'a')!;
    // Should have been laid out by dagre (not the original 1,1)
    expect(a.x === 1 && a.y === 1).toBe(false);
  });

  it('deletions[] removes specified elements without --replace', () => {
    const existing: ExcalidrawFile = {
      type: 'excalidraw',
      version: 2,
      source: 'excalidraw-local-skill',
      elements: [
        { id: 'old', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 } as any,
      ],
      appState: { viewBackgroundColor: '#ffffff' },
      files: {},
    };
    const out = renderSpec({ ...minimalSpec, deletions: ['old'] }, existing);
    expect(out.elements.find(e => e.id === 'old')).toBeUndefined();
  });
});

describe('renderSpec — schema validation', () => {
  it('throws on duplicate node IDs', () => {
    const bad: DiagramSpec = {
      nodes: [{ id: 'a', label: 'A' }, { id: 'a', label: 'A2' }],
    };
    expect(() => renderSpec(bad, null)).toThrow(/duplicate/i);
  });

  it('throws when an edge references an unknown node', () => {
    const bad: DiagramSpec = {
      nodes: [{ id: 'a', label: 'A' }],
      edges: [{ from: 'a', to: 'ghost' }],
    };
    expect(() => renderSpec(bad, null)).toThrow(/ghost|unknown|missing/i);
  });
});
