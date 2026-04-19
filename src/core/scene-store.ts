// SceneStore — file IO + auto-backup + ETag (D18, D15).
//
// Behavior contract (CONTRACTS.md §7):
//   - read():  returns null when scene file is missing.
//              returns { scene, etag } where etag = `"<sha256>"` of canonical JSON.
//   - write(): if existing file's content sha256 == new content sha256 → skip backup.
//              otherwise copy current bytes to backupsDir/current-YYYYMMDD-HHMMSS.excalidraw
//              (collisions → -1, -2 suffix), then overwrite.
//              First write to a non-existent path → no backup (nothing to back up).
//   - clear(): same as write(emptyScene).

import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

import type { ExcalidrawFile } from './spec-schema.js';

export interface SceneStoreOptions {
  backupsDir: string;
}

export interface ReadResult {
  scene: ExcalidrawFile;
  etag: string;
}

export interface WriteResult {
  etag: string;
  backedUp: string | null;
}

export interface SceneStore {
  read(path: string): Promise<ReadResult | null>;
  write(
    path: string,
    scene: ExcalidrawFile,
    opts?: { skipBackup?: boolean },
  ): Promise<WriteResult>;
  clear(
    path: string,
    opts?: { skipBackup?: boolean },
  ): Promise<WriteResult>;
}

/** Canonical serialization used for both ETag computation and on-disk write.
 *  Compact form keeps `"elements":[]` greppable by bash tests and produces
 *  smaller backups; humans rarely read raw scene JSON anyway. */
export function serializeScene(scene: ExcalidrawFile): string {
  return JSON.stringify(scene);
}

/** Compute the quoted ETag (`"<hex>"`) of a string body. */
export function computeETag(body: string): string {
  return `"${createHash('sha256').update(body).digest('hex')}"`;
}

/** Compute the empty-scene ETag (used by GET /api/scene when file missing). */
export function emptySceneETag(): string {
  return computeETag(serializeScene(emptyScene()));
}

export function emptyScene(): ExcalidrawFile {
  return {
    type: 'excalidraw',
    version: 2,
    source: 'excalidraw-local-skill',
    elements: [],
    appState: { viewBackgroundColor: '#ffffff' },
    files: {},
  };
}

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0');
}

function timestamp(date: Date = new Date()): string {
  // local time, second precision: YYYYMMDD-HHMMSS
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${yyyy}${mm}${dd}-${hh}${mi}${ss}`;
}

function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function uniqueBackupPath(backupsDir: string, ts: string): string {
  const base = join(backupsDir, `current-${ts}.excalidraw`);
  if (!existsSync(base)) return base;
  let n = 1;
  while (existsSync(join(backupsDir, `current-${ts}-${n}.excalidraw`))) n += 1;
  return join(backupsDir, `current-${ts}-${n}.excalidraw`);
}

export function createSceneStore(options: SceneStoreOptions): SceneStore {
  const { backupsDir } = options;

  const backupIfNeeded = (
    scenePath: string,
    nextSerialized: string,
    skipBackup: boolean | undefined,
  ): string | null => {
    if (skipBackup) return null;
    if (!existsSync(scenePath)) return null;
    let currentBytes: string;
    try {
      currentBytes = readFileSync(scenePath, 'utf8');
    } catch {
      return null;
    }
    if (computeETag(currentBytes) === computeETag(nextSerialized)) {
      // byte-identical (per ETag) → no-op write, skip backup
      return null;
    }
    ensureDir(backupsDir);
    const target = uniqueBackupPath(backupsDir, timestamp());
    copyFileSync(scenePath, target);
    return target;
  };

  return {
    async read(path: string): Promise<ReadResult | null> {
      if (!existsSync(path)) return null;
      const body = readFileSync(path, 'utf8');
      // Fix #6: Catch JSON parse errors for corrupt scene files
      let scene: ExcalidrawFile;
      try {
        scene = JSON.parse(body) as ExcalidrawFile;
      } catch {
        process.stderr.write(`warning: scene file corrupt at ${path}; treating as empty\n`);
        return null;
      }
      return { scene, etag: computeETag(body) };
    },

    async write(path, scene, opts): Promise<WriteResult> {
      const next = serializeScene(scene);
      const backedUp = backupIfNeeded(path, next, opts?.skipBackup);
      ensureDir(dirname(path));
      writeFileSync(path, next, 'utf8');
      return { etag: computeETag(next), backedUp };
    },

    async clear(path, opts): Promise<WriteResult> {
      const next = serializeScene(emptyScene());
      const backedUp = backupIfNeeded(path, next, opts?.skipBackup);
      ensureDir(dirname(path));
      writeFileSync(path, next, 'utf8');
      return { etag: computeETag(next), backedUp };
    },
  };
}
