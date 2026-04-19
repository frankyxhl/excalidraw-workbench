#!/usr/bin/env node
// CLI: summarize-scene
//   node dist/cli/summarize-scene.mjs <scene-file> [--json] [--max-elements <N>]
//
// Exit codes: 0 ok | 2 arg | 3 file missing | 4 json | 1 generic.

import { ExitCodes } from '../core/exit-codes.js';
import { summarizeScene } from '../core/summarize.js';

interface ParsedArgs {
  scenePath: string;
  json: boolean;
  maxElements: number;
}

function parseArgs(argv: string[]): ParsedArgs {
  let scenePath: string | undefined;
  let json = false;
  let maxElements = 300;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]!;
    if (a === '--json') {
      json = true;
    } else if (a === '--max-elements') {
      const v = argv[i + 1];
      if (!v) throwArg('--max-elements requires a value');
      const n = Number.parseInt(v, 10);
      if (!Number.isFinite(n) || n <= 0) {
        throwArg('--max-elements must be a positive integer');
      }
      maxElements = n;
      i += 1;
    } else if (a.startsWith('--max-elements=')) {
      const n = Number.parseInt(a.slice('--max-elements='.length), 10);
      if (!Number.isFinite(n) || n <= 0) {
        throwArg('--max-elements must be a positive integer');
      }
      maxElements = n;
    } else if (a === '-h' || a === '--help') {
      printUsage();
      process.exit(ExitCodes.SUCCESS);
    } else if (a.startsWith('--')) {
      throwArg(`Unknown flag: ${a}`);
    } else if (scenePath === undefined) {
      scenePath = a;
    } else {
      throwArg(`Unexpected positional argument: ${a}`);
    }
  }
  if (!scenePath) throwArg('Missing required <scene-file> argument');
  return { scenePath, json, maxElements };
}

function throwArg(message: string): never {
  process.stderr.write(`error: ${message}\n`);
  printUsage();
  process.exit(ExitCodes.ARG);
}

function printUsage(): void {
  process.stderr.write(
    'usage: summarize-scene <scene-file> [--json] [--max-elements <N>]\n',
  );
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  try {
    const out = await summarizeScene(args.scenePath, {
      json: args.json,
      maxElements: args.maxElements,
    });
    process.stdout.write(out + '\n');
    return ExitCodes.SUCCESS;
  } catch (e) {
    const code = (e as Error & { code?: string }).code;
    if (code === 'ENOENT') {
      process.stderr.write(`error: ${(e as Error).message}\n`);
      return ExitCodes.FILE_NOT_FOUND;
    }
    if (code === 'EPARSE') {
      process.stderr.write(`error: ${(e as Error).message}\n`);
      return ExitCodes.JSON_PARSE;
    }
    process.stderr.write(`error: ${(e as Error).message}\n`);
    return ExitCodes.GENERIC;
  }
}

main().then(
  code => process.exit(code),
  err => {
    process.stderr.write(`fatal: ${(err as Error).stack ?? err}\n`);
    process.exit(ExitCodes.GENERIC);
  },
);
