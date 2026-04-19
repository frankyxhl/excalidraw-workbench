import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { summarizeScene } from '../src/core/summarize.js';
import type { ExcalidrawFile } from '../src/core/spec-schema.js';

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'exc-summary-'));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function writeScene(content: ExcalidrawFile): string {
  const p = join(tmp, 'current.excalidraw');
  writeFileSync(p, JSON.stringify(content));
  return p;
}

const sampleScene: ExcalidrawFile = {
  type: 'excalidraw',
  version: 2,
  source: 'excalidraw-local-skill',
  appState: { viewBackgroundColor: '#ffffff' },
  files: {},
  elements: [
    { id: 'frontend', type: 'rectangle', x: 100, y: 100, width: 160, height: 60 } as any,
    { id: 'text:frontend', type: 'text', x: 110, y: 120, width: 140, height: 40, text: 'Frontend', containerId: 'frontend' } as any,
    { id: 'api', type: 'rectangle', x: 400, y: 100, width: 160, height: 60 } as any,
    { id: 'text:api', type: 'text', x: 410, y: 120, width: 140, height: 40, text: 'API', containerId: 'api' } as any,
    { id: 'edge:frontend:api', type: 'arrow', x: 260, y: 130, width: 140, height: 0, points: [[0, 0], [140, 0]], startBinding: { elementId: 'frontend' }, endBinding: { elementId: 'api' } } as any,
  ],
};

describe('summarizeScene — text mode', () => {
  it('contains file path, mtime, totals, and per-type breakdown', async () => {
    const p = writeScene(sampleScene);
    const out = await summarizeScene(p, { json: false, maxElements: 300 });
    expect(out).toContain('Scene file:');
    expect(out).toContain(p);
    expect(out).toContain('Updated at:');
    expect(out).toContain('Total elements: 5');
    expect(out).toMatch(/rectangle.*2/);
    expect(out).toMatch(/text.*2/);
    expect(out).toMatch(/arrow.*1/);
  });

  it('lists nodes with id, label, coords, and size', async () => {
    const p = writeScene(sampleScene);
    const out = await summarizeScene(p, { json: false, maxElements: 300 });
    expect(out).toContain('frontend');
    expect(out).toContain('Frontend');
    expect(out).toContain('(100,100)');
    expect(out).toContain('160x60');
  });

  it('lists edges as from -[label]-> to', async () => {
    const p = writeScene(sampleScene);
    const out = await summarizeScene(p, { json: false, maxElements: 300 });
    expect(out).toMatch(/frontend.*->.*api/);
  });
});

describe('summarizeScene — JSON mode', () => {
  it('returns parseable JSON with expected keys', async () => {
    const p = writeScene(sampleScene);
    const out = await summarizeScene(p, { json: true, maxElements: 300 });
    const parsed = JSON.parse(out);
    expect(parsed).toHaveProperty('path', p);
    expect(parsed).toHaveProperty('mtime');
    expect(parsed).toHaveProperty('totals');
    expect(parsed).toHaveProperty('nodes');
    expect(parsed).toHaveProperty('edges');
    expect(parsed.totals.total).toBe(5);
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.edges).toHaveLength(1);
  });
});

describe('summarizeScene — truncation (PRD §15.2)', () => {
  it('truncates when element count exceeds max-elements', async () => {
    const big: ExcalidrawFile = {
      ...sampleScene,
      elements: Array.from({ length: 500 }, (_, i) => ({
        id: `n${i}`, type: 'rectangle', x: i, y: 0, width: 10, height: 10,
      })) as any,
    };
    const p = writeScene(big);
    const out = await summarizeScene(p, { json: false, maxElements: 50 });
    expect(out).toMatch(/truncated/i);
    expect(out).toContain('Total elements: 500');
  });
});

describe('summarizeScene — error handling', () => {
  it('throws (or rejects with code) when scene file is missing', async () => {
    await expect(summarizeScene(join(tmp, 'no-such-file.excalidraw'), { json: false, maxElements: 300 }))
      .rejects.toThrow();
  });
});
