import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = resolve(__dirname, '..');
const renderCli = join(repoRoot, 'dist', 'cli', 'render-spec.mjs');
const summarizeCli = join(repoRoot, 'dist', 'cli', 'summarize-scene.mjs');

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'exc-exit-'));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

function runCli(cli: string, args: string[]) {
  return spawnSync('node', [cli, ...args], { encoding: 'utf8' });
}

describe('render-spec CLI — exit codes (PRD §14.2 + D20)', () => {
  it('built CLI must exist (worker has run npm run build)', () => {
    expect(existsSync(renderCli)).toBe(true);
  });

  it('exits 0 on a valid spec', () => {
    const spec = { nodes: [{ id: 'a', label: 'A' }] };
    const specPath = join(tmp, 'good.spec.json');
    const outPath = join(tmp, 'out.excalidraw');
    writeFileSync(specPath, JSON.stringify(spec));
    const r = runCli(renderCli, [specPath, '--out', outPath, '--no-backup']);
    expect(r.status).toBe(0);
  });

  it('exits 2 on missing required argument', () => {
    const r = runCli(renderCli, []);
    expect(r.status).toBe(2);
  });

  it('exits 3 on missing spec file', () => {
    const r = runCli(renderCli, [join(tmp, 'no-such.json')]);
    expect(r.status).toBe(3);
  });

  it('exits 4 on invalid JSON', () => {
    const specPath = join(tmp, 'bad.spec.json');
    writeFileSync(specPath, '{not valid');
    const r = runCli(renderCli, [specPath]);
    expect(r.status).toBe(4);
  });

  it('exits 5 on schema validation failure (duplicate IDs)', () => {
    const specPath = join(tmp, 'dup.spec.json');
    writeFileSync(specPath, JSON.stringify({
      nodes: [{ id: 'a', label: 'A' }, { id: 'a', label: 'A' }],
    }));
    const r = runCli(renderCli, [specPath]);
    expect(r.status).toBe(5);
  });
});

describe('summarize-scene CLI — exit codes', () => {
  it('built CLI must exist', () => {
    expect(existsSync(summarizeCli)).toBe(true);
  });

  it('exits 2 on missing argument', () => {
    const r = runCli(summarizeCli, []);
    expect(r.status).toBe(2);
  });

  it('exits 3 on missing scene file', () => {
    const r = runCli(summarizeCli, [join(tmp, 'no-such.excalidraw')]);
    expect(r.status).toBe(3);
  });

  it('exits 4 on invalid JSON scene', () => {
    const p = join(tmp, 'bad.excalidraw');
    writeFileSync(p, '{not valid');
    const r = runCli(summarizeCli, [p]);
    expect(r.status).toBe(4);
  });

  it('exits 0 on valid scene', () => {
    const p = join(tmp, 'ok.excalidraw');
    writeFileSync(p, JSON.stringify({
      type: 'excalidraw', version: 2, source: 'x',
      elements: [], appState: {}, files: {},
    }));
    const r = runCli(summarizeCli, [p]);
    expect(r.status).toBe(0);
  });
});
