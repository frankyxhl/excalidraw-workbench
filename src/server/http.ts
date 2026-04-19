// Express app factory.
// All file IO routes through SceneStore so auto-backup + ETag are honored.

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import express, { type Express, type Request, type Response } from 'express';

import {
  computeETag,
  createSceneStore,
  emptyScene,
  emptySceneETag,
  serializeScene,
  type SceneStore,
} from '../core/scene-store.js';
import type { ExcalidrawFile } from '../core/spec-schema.js';

export interface CreateAppOptions {
  scenePath: string;
  workbenchDistDir?: string | undefined;
  store?: SceneStore;
}

function backupsDirFor(scenePath: string): string {
  return join(dirname(scenePath), 'backups');
}

async function readSceneOrEmpty(
  store: SceneStore,
  scenePath: string,
): Promise<{ scene: ExcalidrawFile; etag: string }> {
  const r = await store.read(scenePath);
  if (r) return r;
  const scene = emptyScene();
  return { scene, etag: emptySceneETag() };
}

export function createApp(options: CreateAppOptions): Express {
  const { scenePath, workbenchDistDir } = options;
  const store =
    options.store ?? createSceneStore({ backupsDir: backupsDirFor(scenePath) });

  const app: Express = express();
  // Capture raw body for PUT to support strict JSON parsing + accurate 400s.
  app.use(
    express.json({
      limit: '32mb',
      // We treat any parse failure as a 400 below via error middleware.
    }),
  );

  app.get('/health', async (_req: Request, res: Response) => {
    const { etag } = await readSceneOrEmpty(store, scenePath);
    res.status(200).json({ status: 'ok', scene: scenePath, etag });
  });

  app.get('/api/scene', async (_req: Request, res: Response) => {
    const { scene, etag } = await readSceneOrEmpty(store, scenePath);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(scene);
  });

  app.put('/api/scene', async (req: Request, res: Response) => {
    const ifMatch = req.header('If-Match');
    if (!ifMatch) {
      res.status(428).json({ error: 'If-Match header required' });
      return;
    }
    // express.json sets req.body to {} for empty/invalid bodies if strict;
    // we double-check structure.
    const body = req.body as unknown;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      !('type' in body) ||
      !Array.isArray((body as Record<string, unknown>).elements)
    ) {
      res.status(400).json({ error: 'Invalid scene body' });
      return;
    }

    const current = await readSceneOrEmpty(store, scenePath);
    if (ifMatch !== current.etag) {
      res.status(409).json({
        error: 'ETag mismatch',
        etag: current.etag,
      });
      return;
    }

    const next = body as ExcalidrawFile;
    const written = await store.write(scenePath, next);
    res.status(200).json({ etag: written.etag });
  });

  app.post('/api/clear', async (_req: Request, res: Response) => {
    const result = await store.clear(scenePath);
    res.status(200).json({ etag: result.etag });
  });

  // Static UI assets, when a built workbench is provided.
  if (workbenchDistDir && existsSync(workbenchDistDir)) {
    app.use(express.static(workbenchDistDir, { index: 'index.html' }));
    app.get('/', (_req: Request, res: Response) => {
      res.sendFile(join(workbenchDistDir, 'index.html'));
    });
  }

  // JSON parse / generic error handler — must be last and have 4 args.
  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      _next: express.NextFunction,
    ) => {
      const e = err as { type?: string; status?: number; message?: string };
      if (e?.type === 'entity.parse.failed') {
        res.status(400).json({ error: 'Invalid JSON body' });
        return;
      }
      const status = typeof e?.status === 'number' ? e.status : 500;
      res.status(status).json({ error: e?.message ?? 'Internal error' });
    },
  );

  return app;
}

// Re-export for callers that want to spin up a real server.
export { computeETag, serializeScene };
