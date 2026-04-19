#!/usr/bin/env node
// CLI: render-spec
//   node dist/cli/render-spec.mjs <spec-file> [--out <path>] [--replace] [--no-backup]
//
// Exit codes (PRD §14.2 + D20):
//   0 success | 2 arg | 3 file missing | 4 json | 5 schema | 1 generic

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { ExitCodes } from '../core/exit-codes.js';
import { renderSpec } from '../core/render.js';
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

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const specRaw = readJsonFile<unknown>(args.specPath);

  let currentScene: ExcalidrawFile | null = null;
  const outAbs = resolve(args.outPath);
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

  // Apply --replace override at the spec level
  const specWithMode =
    args.replace
      ? { ...(specRaw as Record<string, unknown>), mode: 'replace' as const }
      : (specRaw as Record<string, unknown>);

  let next: ExcalidrawFile;
  try {
    next = renderSpec(specWithMode as never, currentScene);
  } catch (e) {
    if (e instanceof SpecValidationError || e instanceof SpecParseError) {
      process.stderr.write(`error: ${e.message}\n`);
      return ExitCodes.SCHEMA;
    }
    process.stderr.write(`error: ${(e as Error).message}\n`);
    return ExitCodes.GENERIC;
  }

  const backupsDir = join(dirname(outAbs), 'backups');
  const store = createSceneStore({ backupsDir });
  const result = await store.write(outAbs, next, { skipBackup: args.noBackup });

  // One-line summary per CONTRACTS §4.1 step 7
  let kept = 0;
  let updated = 0;
  let added = 0;
  if (currentScene) {
    const existingIds = new Set(currentScene.elements.map(e => e.id));
    for (const el of next.elements) {
      if (existingIds.has(el.id)) updated += 1;
      else added += 1;
    }
    for (const el of currentScene.elements) {
      if (!next.elements.find(n => n.id === el.id)) {
        // fully removed (deletions or replace)
      } else if (next.elements.find(n => n.id === el.id) && !existingIds.has(el.id)) {
        // unreachable
      }
    }
    kept = next.elements.filter(
      n => existingIds.has(n.id) && currentScene!.elements.some(e => e.id === n.id),
    ).length;
  } else {
    added = next.elements.length;
  }

  process.stdout.write(
    `rendered ${next.elements.length} elements (${added} new, ${updated} updated, ${kept} kept) → ${outAbs}\n`,
  );
  if (result.backedUp) {
    process.stdout.write(`backup: ${result.backedUp}\n`);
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
