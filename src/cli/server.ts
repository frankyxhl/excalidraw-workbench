#!/usr/bin/env node
// CLI: server
//   node dist/cli/server.mjs [--port <N>] [--host <addr>] [--scene <path>]
//
// Defaults: port 3131, host 127.0.0.1, scene .excalidraw-workbench/current.excalidraw.
// Refuses non-loopback hosts unless EXCALIDRAW_ALLOW_REMOTE=1.

import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { ExitCodes } from '../core/exit-codes.js';
import { createApp } from '../server/http.js';

interface ParsedArgs {
  port: number;
  host: string;
  scenePath: string;
  workbenchDistDir: string | undefined;
  allowRemote: boolean;
}

const DEFAULT_PORT = 3131;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_SCENE = '.excalidraw-workbench/current.excalidraw';

function parseArgs(argv: string[]): ParsedArgs {
  const envPort = process.env.EXCALIDRAW_PORT
    ? Number.parseInt(process.env.EXCALIDRAW_PORT, 10)
    : NaN;
  const envHost = process.env.EXCALIDRAW_HOST;
  const envScene = process.env.EXCALIDRAW_SCENE;
  const envDist = process.env.EXCALIDRAW_DIST_DIR;

  let port = Number.isFinite(envPort) ? envPort : DEFAULT_PORT;
  let host = envHost && envHost.length > 0 ? envHost : DEFAULT_HOST;
  let scenePath = envScene && envScene.length > 0 ? envScene : DEFAULT_SCENE;
  let workbenchDistDir =
    envDist && envDist.length > 0 ? envDist : undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]!;
    if (a === '--port') {
      const v = argv[i + 1];
      if (!v) bail(ExitCodes.ARG, '--port requires a value');
      port = Number.parseInt(v, 10);
      i += 1;
    } else if (a === '--host') {
      const v = argv[i + 1];
      if (!v) bail(ExitCodes.ARG, '--host requires a value');
      host = v;
      i += 1;
    } else if (a === '--scene') {
      const v = argv[i + 1];
      if (!v) bail(ExitCodes.ARG, '--scene requires a value');
      scenePath = v;
      i += 1;
    } else if (a === '--dist') {
      const v = argv[i + 1];
      if (!v) bail(ExitCodes.ARG, '--dist requires a value');
      workbenchDistDir = v;
      i += 1;
    } else if (a === '-h' || a === '--help') {
      process.stderr.write(
        'usage: server [--port N] [--host addr] [--scene path] [--dist path]\n',
      );
      process.exit(ExitCodes.SUCCESS);
    } else {
      bail(ExitCodes.ARG, `Unknown argument: ${a}`);
    }
  }

  if (!Number.isFinite(port) || port <= 0 || port > 65535) {
    bail(ExitCodes.ARG, `Invalid port: ${port}`);
  }

  // Reject non-loopback hosts unless explicitly allowed (PRD §11.2).
  if (host !== '127.0.0.1' && host !== 'localhost') {
    if (process.env.EXCALIDRAW_ALLOW_REMOTE !== '1') {
      bail(
        ExitCodes.ARG,
        `Refusing to bind to ${host} (non-loopback). Set EXCALIDRAW_ALLOW_REMOTE=1 to override.`,
      );
    }
  }

  return { port, host, scenePath: resolve(scenePath), workbenchDistDir, allowRemote: process.env.EXCALIDRAW_ALLOW_REMOTE === '1' };
}

function bail(code: number, msg: string): never {
  process.stderr.write(`error: ${msg}\n`);
  process.exit(code);
}

function autoDistDir(): string | undefined {
  const candidates = [
    resolve(process.cwd(), 'workbench/dist'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return undefined;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  // Fix #5: Security notice for remote binding (PRD §11.2.3)
  if (args.allowRemote && args.host !== '127.0.0.1' && args.host !== 'localhost') {
    process.stderr.write(`WARNING: binding to non-loopback host ${args.host} — UI is reachable from the network\n`);
  }

  const dist = args.workbenchDistDir ?? autoDistDir();
  const app = createApp({
    scenePath: args.scenePath,
    workbenchDistDir: dist,
  });
  const server = createServer(app);
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      process.stderr.write(
        `error: port ${args.port} already in use on ${args.host}\n`,
      );
      process.exit(ExitCodes.PORT_CONFLICT);
    }
    process.stderr.write(`error: ${err.message}\n`);
    process.exit(ExitCodes.SERVICE_START);
  });
  server.listen(args.port, args.host, () => {
    const url = `http://${args.host}:${args.port}`;
    process.stdout.write(`excalidraw-local-skill server listening at ${url}\n`);
    process.stdout.write(`scene: ${args.scenePath}\n`);
    if (dist) {
      process.stdout.write(`UI: ${dist}\n`);
    } else {
      process.stdout.write(`UI: (not built — run 'npm run build:ui')\n`);
    }
  });
}

main().catch(err => {
  process.stderr.write(`fatal: ${(err as Error).stack ?? err}\n`);
  process.exit(ExitCodes.SERVICE_START);
});
