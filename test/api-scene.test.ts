import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp } from '../src/server/http.js';
import type { ExcalidrawFile } from '../src/core/spec-schema.js';

const emptyScene: ExcalidrawFile = {
  type: 'excalidraw',
  version: 2,
  source: 'excalidraw-local-skill',
  elements: [],
  appState: { viewBackgroundColor: '#ffffff' },
  files: {},
};

let tmp: string;
let scenePath: string;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'exc-api-'));
  scenePath = join(tmp, 'current.excalidraw');
  app = createApp({ scenePath, workbenchDistDir: undefined });
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('GET /health', () => {
  it('returns 200 ok with scene path', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.scene).toBe(scenePath);
    expect(res.body.etag).toBeDefined();
  });
});

describe('GET /api/scene', () => {
  it('returns empty scene + ETag when file does not exist', async () => {
    const res = await request(app).get('/api/scene');
    expect(res.status).toBe(200);
    expect(res.headers.etag).toMatch(/^"[a-f0-9]+"$/);
    expect(res.body.type).toBe('excalidraw');
    expect(res.body.elements).toEqual([]);
  });

  it('returns existing scene content with ETag', async () => {
    writeFileSync(scenePath, JSON.stringify(emptyScene));
    const res = await request(app).get('/api/scene');
    expect(res.status).toBe(200);
    expect(res.headers.etag).toBeDefined();
    expect(res.body).toEqual(emptyScene);
  });
});

describe('PUT /api/scene — ETag arbitration (D15)', () => {
  it('rejects without If-Match header', async () => {
    const res = await request(app)
      .put('/api/scene')
      .set('Content-Type', 'application/json')
      .send(emptyScene);
    expect([400, 412, 428]).toContain(res.status);
  });

  it('returns 200 when If-Match matches current ETag', async () => {
    const get1 = await request(app).get('/api/scene');
    const etag = get1.headers.etag;
    const res = await request(app)
      .put('/api/scene')
      .set('If-Match', etag)
      .set('Content-Type', 'application/json')
      .send({ ...emptyScene, elements: [{ id: 'x', type: 'rectangle', x: 1, y: 2, width: 10, height: 10 }] });
    expect(res.status).toBe(200);
    expect(res.body.etag).toBeDefined();
    expect(res.body.etag).not.toBe(etag);
  });

  it('returns 409 when If-Match is stale, with current etag in body', async () => {
    const get1 = await request(app).get('/api/scene');
    const stale = '"deadbeef"';
    const res = await request(app)
      .put('/api/scene')
      .set('If-Match', stale)
      .set('Content-Type', 'application/json')
      .send(emptyScene);
    expect(res.status).toBe(409);
    expect(res.body.etag).toBeDefined();
    expect(res.body.etag).not.toBe(stale);
  });

  it('returns 400 on invalid JSON body', async () => {
    const get1 = await request(app).get('/api/scene');
    const res = await request(app)
      .put('/api/scene')
      .set('If-Match', get1.headers.etag)
      .set('Content-Type', 'application/json')
      .send('{not valid json');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/clear', () => {
  it('writes empty scene and returns new etag', async () => {
    writeFileSync(scenePath, JSON.stringify({
      ...emptyScene,
      elements: [{ id: 'x', type: 'rectangle', x: 0, y: 0, width: 10, height: 10 }],
    }));
    const res = await request(app).post('/api/clear');
    expect(res.status).toBe(200);
    expect(res.body.etag).toBeDefined();
    const onDisk = JSON.parse(readFileSync(scenePath, 'utf8'));
    expect(onDisk.elements).toEqual([]);
  });
});
