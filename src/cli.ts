#!/usr/bin/env node
import { homedir } from 'node:os';
import { join } from 'node:path';
import { LedgerStore } from './core/ledger.js';
import { recordCapture } from './core/capture.js';
import { rerunRun } from './core/rerun.js';
import { explainRun } from './core/explain.js';
import { installHook, removeHook, detectShell, defaultRcPath } from './core/hook.js';
import { startServer } from './core/server.js';
import { exportLedger, serializeExport, parseExport, importLedger } from './core/exporter.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB = join(homedir(), '.commandledger', 'ledger.db');

function dbPath(): string {
  return process.env.COMMANDLEDGER_DB ?? DEFAULT_DB;
}

function parseArgs(argv: string[]): { cmd: string; positional: string[]; flags: Record<string, string | boolean> } {
  const [cmd = '', ...rest] = argv;
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--') { positional.push(...rest.slice(i + 1)); break; }
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i++; }
      else flags[key] = true;
    } else positional.push(a);
  }
  return { cmd, positional, flags };
}

function printUsage(): void {
  console.log(`CommandLedger — local-first command ledger

Usage:
  commandledger record --command "..." [--exit-code N] [--cwd PATH]
  commandledger capture -- <command>
  commandledger rerun <id>
  commandledger explain <id>
  commandledger install-hook [--shell zsh|bash] | uninstall-hook [--shell zsh|bash]
  commandledger export [--out file]
  commandledger import <file>
  commandledger serve [--port N]
  commandledger help | --help | -h
`);
}

async function main(): Promise<void> {
  const { cmd, positional, flags } = parseArgs(process.argv.slice(2));
  const store = new LedgerStore(dbPath());

  if (cmd === '--help' || cmd === '-h') {
    printUsage();
    store.close();
    return;
  }

  try {
    switch (cmd) {
      case 'record': {
        const command = String(flags.command ?? positional[0] ?? '');
        if (!command) { console.error('Usage: commandledger record --command "..." [--exit-code N] [--cwd PATH]'); process.exit(2); }
        const exitCode = flags['exit-code'] !== undefined ? Number(flags['exit-code']) : 0;
        const cwd = String(flags.cwd ?? process.cwd());
        const id = store.addRun({ command, exitCode, durationMs: 0, cwd });
        console.log(id);
        break;
      }
      case 'capture': {
        const command = positional.join(' ');
        if (!command) { console.error('Usage: commandledger capture -- <command>'); process.exit(2); }
        const { id, result } = await recordCapture(store, { command, cwd: flags.cwd ? String(flags.cwd) : undefined });
        console.log(`recorded #${id} (exit ${result.exitCode}, ${result.durationMs}ms)`);
        break;
      }
      case 'rerun': {
        const id = Number(positional[0]);
        if (!id) { console.error('Usage: commandledger rerun <id>'); process.exit(2); }
        const { run } = await rerunRun(store, id);
        console.log(`rerun #${run.id}: exit ${run.exitCode} in ${run.durationMs}ms`);
        break;
      }
      case 'explain': {
        const id = Number(positional[0]);
        const run = store.getRun(id);
        if (!run) { console.error(`Run ${id} not found`); process.exit(1); }
        const ex = explainRun(run);
        console.log(ex ? `${ex.category}: ${ex.reason}\n${ex.suggestion}` : '(success — nothing to explain)');
        break;
      }
      case 'install-hook':
      case 'uninstall-hook': {
        const shellFlag = flags.shell ? String(flags.shell) : undefined;
        if (shellFlag !== undefined && shellFlag !== 'zsh' && shellFlag !== 'bash') {
          console.error(`Invalid --shell "${shellFlag}". Use --shell zsh|bash`);
          process.exit(2);
        }
        const shell = shellFlag ?? detectShell();
        if (!shell) { console.error('Could not detect shell (zsh/bash). Use --shell zsh|bash'); process.exit(1); }
        const rc = defaultRcPath(shell, homedir());
        if (cmd === 'install-hook') {
          const res = installHook({ shell, rcPath: rc });
          console.log(res.added ? `Hook installed in ${rc}` : `Hook already present in ${rc}`);
        } else {
          console.log(removeHook(rc) ? `Hook removed from ${rc}` : `No hook found in ${rc}`);
        }
        break;
      }
      case 'export': {
        const data = exportLedger(store);
        const json = serializeExport(data);
        const out = flags.out ? String(flags.out) : undefined;
        if (out) writeFileSync(out, json);
        else console.log(json);
        break;
      }
      case 'import': {
        const file = flags.file ? String(flags.file) : positional[0];
        if (!file) { console.error('Usage: commandledger import <file>'); process.exit(2); }
        const data = parseExport(readFileSync(file, 'utf8'));
        const res = importLedger(store, data);
        console.log(`imported ${res.runsImported} runs, ${res.snippetsImported} snippets`);
        break;
      }
      case 'serve': {
        const port = flags.port ? Number(flags.port) : 3737;
        const { port: actual } = await startServer({ store, webDir: join(__dirname, '..', 'web'), port });
        console.log(`CommandLedger UI: http://127.0.0.1:${actual}`);
        break;
      }
      case '':
      case 'help':
        printUsage();
        break;
      default:
        console.error(`Unknown command: ${cmd}`);
        process.exit(2);
    }
  } finally {
    if (cmd !== 'serve') store.close();
  }
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
