#!/usr/bin/env node
// CLI: render-spec
//   node dist/cli/render-spec.mjs <spec-file> [--out <path>] [--replace] [--no-backup]
//
// Exit codes (PRD §14.2 + D20):
//   0 success | 2 arg | 3 file missing | 4 json | 5 schema | 1 generic

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { ExitCodes } from '../core/exit-codes.js';
import { renderSpecWithMeta } from '../core/render.js';
import {
  SpecParseError,
  SpecValidationError,
  type ExcalidrawFile,
} from '../core/spec-schema.js';
import { createSceneStore } from '../core/scene-store.js';

interface ParsedArgs {
  specPath: string;
  outPath: string;
  replace: boolean;
  noBackup: boolean;
}

const DEFAULT_OUT = '.excalidraw-workbench/current.excalidraw';

function parseArgs(argv: string[]): ParsedArgs {
  let specPath: string | undefined;
  let outPath: string = DEFAULT_OUT;
  let replace = false;
  let noBackup = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]!;
    if (a === '--out') {
      const v = argv[i + 1];
      if (!v) throwArg('--out requires a value');
      outPath = v;
      i += 1;
    } else if (a.startsWith('--out=')) {
      outPath = a.slice('--out='.length);
    } else if (a === '--replace') {
      replace = true;
    } else if (a === '--no-backup') {
      noBackup = true;
    } else if (a === '-h' || a === '--help') {
      printUsage();
      process.exit(ExitCodes.SUCCESS);
    } else if (a.startsWith('--')) {
      throwArg(`Unknown flag: ${a}`);
    } else if (specPath === undefined) {
      specPath = a;
    } else {
      throwArg(`Unexpected positional argument: ${a}`);
    }
  }
  if (!specPath) throwArg('Missing required <spec-file> argument');
  return { specPath, outPath, replace, noBackup };
}

function throwArg(message: string): never {
  process.stderr.write(`error: ${message}\n`);
  printUsage();
  process.exit(ExitCodes.ARG);
}

function printUsage(): void {
  process.stderr.write(
    'usage: render-spec <spec-file> [--out <path>] [--replace] [--no-backup]\n',
  );
}

function readJsonFile<T>(path: string): T {
  if (!existsSync(path)) {
    process.stderr.write(`error: file not found: ${path}\n`);
    process.exit(ExitCodes.FILE_NOT_FOUND);
  }
  const raw = readFileSync(path, 'utf8');
  try {
    return JSON.parse(raw) as T;
  } catch (e) {
    process.stderr.write(`error: invalid JSON in ${path}: ${(e as Error).message}\n`);
    process.exit(ExitCodes.JSON_PARSE);
  }
}

// Fix #1: Check if UI server is alive
function isServerAlive(pidPath: string): { pid: number } | null {
  if (!existsSync(pidPath)) return null;
  const raw = readFileSync(pidPath, 'utf8').trim();
  const pid = Number.parseInt(raw, 10);
  if (!Number.isFinite(pid) || pid <= 0) return null;
  try {
    process.kill(pid, 0);
  } catch {
    return null;
  }
  return { pid };
}

// Fix #1: Probe health endpoint
async function probeHealth(baseUrl: string): Promise<boolean> {
  try {
    const r = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1000) });
    return r.status === 200;
  } catch {
    return false;
  }
}

// Fix #1: Fetch scene via API
async function fetchSceneViaApi(
  baseUrl: string,
): Promise<{ scene: ExcalidrawFile; etag: string } | null> {
  try {
    const r = await fetch(`${baseUrl}/api/scene`, { signal: AbortSignal.timeout(2000) });
    if (r.status !== 200) return null;
    const etag = r.headers.get('ETag') ?? '""';
    const scene = (await r.json()) as ExcalidrawFile;
    return { scene, etag };
  } catch {
    return null;
  }
}

// Fix #1: PUT scene via API with If-Match
async function putSceneViaApi(
  baseUrl: string,
  scene: ExcalidrawFile,
  etag: string,
): Promise<{ success: true; etag: string } | { success: false; conflict: true } | { success: false; error: string; status?: number }> {
  try {
    const r = await fetch(`${baseUrl}/api/scene`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'If-Match': etag,
      },
      body: JSON.stringify(scene),
      signal: AbortSignal.timeout(5000),
    });
    if (r.status === 200) {
      const body = (await r.json()) as { etag?: string };
      return { success: true, etag: body.etag ?? '""' };
    }
    if (r.status === 409) {
      return { success: false, conflict: true };
    }
    const bodyText = await r.text();
    return { success: false, error: bodyText, status: r.status };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const specRaw = readJsonFile<unknown>(args.specPath);

  const outAbs = resolve(args.outPath);
  const pidPath = join(dirname(outAbs), 'server.pid');
  const host = process.env.EXCALIDRAW_HOST ?? '127.0.0.1';
  const port = process.env.EXCALIDRAW_PORT ?? '3131';
  const baseUrl = `http://${host}:${port}`;

  // Fix #1: Check if UI server is alive
  const serverAlive = isServerAlive(pidPath) && await probeHealth(baseUrl);

  // Apply --replace override at the spec level
  const specWithMode =
    args.replace
      ? { ...(specRaw as Record<string, unknown>), mode: 'replace' as const }
      : (specRaw as Record<string, unknown>);

  if (serverAlive) {
    // Fix #1: UI is alive — go through API
    const fetched = await fetchSceneViaApi(baseUrl);
    if (!fetched) {
      // Network error fetching — fall through to disk path
      process.stderr.write(`warning: could not fetch scene from ${baseUrl}/api/scene; falling back to disk\n`);
    } else {
      const { scene: currentScene, etag } = fetched;
      let result;
      try {
        result = renderSpecWithMeta(specWithMode as never, currentScene);
      } catch (e) {
        if (e instanceof SpecValidationError || e instanceof SpecParseError) {
          process.stderr.write(`error: ${e.message}\n`);
          return ExitCodes.SCHEMA;
        }
        process.stderr.write(`error: ${(e as Error).message}\n`);
        return ExitCodes.GENERIC;
      }
      const next = result.file;
      const specIds = result.specProducedIds;

      // First PUT attempt
      let putResult = await putSceneViaApi(baseUrl, next, etag);

      // On 409, refetch and retry once
      if (!putResult.success && 'conflict' in putResult && putResult.conflict) {
        const refetched = await fetchSceneViaApi(baseUrl);
        if (!refetched) {
          process.stderr.write(`error: scene was modified during render and refetch failed\n`);
          return ExitCodes.GENERIC;
        }
        // Re-render with the latest scene
        try {
          result = renderSpecWithMeta(specWithMode as never, refetched.scene);
        } catch (e) {
          if (e instanceof SpecValidationError || e instanceof SpecParseError) {
            process.stderr.write(`error: ${e.message}\n`);
            return ExitCodes.SCHEMA;
          }
          process.stderr.write(`error: ${(e as Error).message}\n`);
          return ExitCodes.GENERIC;
        }
        const nextRetry = result.file;
        putResult = await putSceneViaApi(baseUrl, nextRetry, refetched.etag);
        if (!putResult.success && 'conflict' in putResult && putResult.conflict) {
          process.stderr.write(`error: scene was modified twice during render; aborting (try again)\n`);
          return 1;
        }
      }

      if (!putResult.success) {
        if ('error' in putResult) {
          const statusPart = putResult.status ? `HTTP ${putResult.status} from ` : '';
          process.stderr.write(`error: ${statusPart}PUT /api/scene: ${putResult.error}\n`);
        }
        return 1;
      }

      // Fix #7: Compute counters correctly using specProducedIds
      const existingIds = new Set(currentScene.elements.map(e => e.id));
      let added = 0;
      let updated = 0;
      let kept = 0;
      for (const id of specIds) {
        if (existingIds.has(id)) updated += 1;
        else added += 1;
      }
      for (const el of next.elements) {
        if (!specIds.has(el.id) && existingIds.has(el.id)) kept += 1;
      }

      // Output summary (via UI API)
      process.stdout.write(
        `rendered ${next.elements.length} elements (${added} new, ${updated} updated, ${kept} kept) → ${baseUrl}/api/scene (via UI API)\n`,
      );
      // No backup line — server handles backups
      return ExitCodes.SUCCESS;
    }
  }

  // Disk path (either UI is dead or we fell through from API failure)
  let currentScene: ExcalidrawFile | null = null;
  if (existsSync(outAbs)) {
    try {
      currentScene = JSON.parse(readFileSync(outAbs, 'utf8')) as ExcalidrawFile;
    } catch (e) {
      process.stderr.write(
        `warning: existing scene at ${outAbs} could not be parsed; treating as empty (${(e as Error).message})\n`,
      );
      currentScene = null;
    }
  }

  let result;
  try {
    result = renderSpecWithMeta(specWithMode as never, currentScene);
  } catch (e) {
    if (e instanceof SpecValidationError || e instanceof SpecParseError) {
      process.stderr.write(`error: ${e.message}\n`);
      return ExitCodes.SCHEMA;
    }
    process.stderr.write(`error: ${(e as Error).message}\n`);
    return ExitCodes.GENERIC;
  }

  const next = result.file;
  const specIds = result.specProducedIds;

  const backupsDir = join(dirname(outAbs), 'backups');
  const store = createSceneStore({ backupsDir });
  const writeResult = await store.write(outAbs, next, { skipBackup: args.noBackup });

  // Fix #7: Compute counters correctly using specProducedIds
  const existingIds = new Set(currentScene ? currentScene.elements.map(e => e.id) : []);
  let added = 0;
  let updated = 0;
  let kept = 0;
  for (const id of specIds) {
    if (existingIds.has(id)) updated += 1;
    else added += 1;
  }
  for (const el of next.elements) {
    if (!specIds.has(el.id) && existingIds.has(el.id)) kept += 1;
  }

  process.stdout.write(
    `rendered ${next.elements.length} elements (${added} new, ${updated} updated, ${kept} kept) → ${outAbs}\n`,
  );
  if (writeResult.backedUp) {
    process.stdout.write(`backup: ${writeResult.backedUp}\n`);
  }
  return ExitCodes.SUCCESS;
}

main().then(
  code => process.exit(code),
  err => {
    process.stderr.write(`fatal: ${(err as Error).stack ?? err}\n`);
    process.exit(ExitCodes.GENERIC);
  },
);
