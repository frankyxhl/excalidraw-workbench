import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSceneStore } from '../src/core/scene-store.js';
import type { ExcalidrawFile } from '../src/core/spec-schema.js';

const emptyScene: ExcalidrawFile = {
  type: 'excalidraw',
  version: 2,
  source: 'excalidraw-local-skill',
  elements: [],
  appState: { viewBackgroundColor: '#ffffff' },
  files: {},
};

const oneElementScene: ExcalidrawFile = {
  ...emptyScene,
  elements: [{ id: 'x', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 } as any],
};

let tmp: string;
let scenePath: string;
let backupsDir: string;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'exc-backup-'));
  scenePath = join(tmp, 'current.excalidraw');
  backupsDir = join(tmp, 'backups');
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('SceneStore.write — auto-backup (D18)', () => {
  it('first write does not create a backup (nothing to back up)', async () => {
    const store = createSceneStore({ backupsDir });
    const result = await store.write(scenePath, emptyScene);
    expect(result.backedUp).toBeNull();
    expect(existsSync(backupsDir)).toBe(false);
  });

  it('subsequent write with different content creates a backup', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, emptyScene);
    const result = await store.write(scenePath, oneElementScene);
    expect(result.backedUp).not.toBeNull();
    expect(existsSync(result.backedUp!)).toBe(true);
    const backed = JSON.parse(readFileSync(result.backedUp!, 'utf8'));
    expect(backed).toEqual(emptyScene);
  });

  it('backup filename matches current-YYYYMMDD-HHMMSS.excalidraw pattern', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, emptyScene);
    const result = await store.write(scenePath, oneElementScene);
    expect(result.backedUp!).toMatch(/current-\d{8}-\d{6}(?:-\d+)?\.excalidraw$/);
  });

  it('skips backup when new content is byte-identical (no-op)', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, oneElementScene);
    const before = existsSync(backupsDir) ? readdirSync(backupsDir).length : 0;
    const result = await store.write(scenePath, oneElementScene);
    expect(result.backedUp).toBeNull();
    const after = existsSync(backupsDir) ? readdirSync(backupsDir).length : 0;
    expect(after).toBe(before);
  });

  it('honors skipBackup option', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, emptyScene);
    const result = await store.write(scenePath, oneElementScene, { skipBackup: true });
    expect(result.backedUp).toBeNull();
  });
});

describe('SceneStore.clear — also backs up', () => {
  it('backs up before clearing existing scene', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, oneElementScene);
    const result = await store.clear(scenePath);
    expect(result.backedUp).not.toBeNull();
    const onDisk = JSON.parse(readFileSync(scenePath, 'utf8'));
    expect(onDisk.elements).toEqual([]);
  });
});

describe('SceneStore.read — round trip with ETag', () => {
  it('returns null for missing scene file', async () => {
    const store = createSceneStore({ backupsDir });
    const result = await store.read(scenePath);
    expect(result).toBeNull();
  });

  it('returns scene + etag for existing file', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, oneElementScene);
    const result = await store.read(scenePath);
    expect(result).not.toBeNull();
    expect(result!.scene).toEqual(oneElementScene);
    expect(result!.etag).toMatch(/^"[a-f0-9]+"$/);
  });

  it('etag changes when content changes', async () => {
    const store = createSceneStore({ backupsDir });
    await store.write(scenePath, emptyScene);
    const r1 = await store.read(scenePath);
    await store.write(scenePath, oneElementScene);
    const r2 = await store.read(scenePath);
    expect(r1!.etag).not.toBe(r2!.etag);
  });
});
