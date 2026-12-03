import { spawn } from 'node:child_process';
import { LedgerStore } from './ledger.js';

export interface CaptureOptions {
  command: string;
  cwd?: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  shell?: string;
}

export interface CaptureResult {
  exitCode: number;
  durationMs: number;
  outputTail: string;
  timedOut: boolean;
}

export const DEFAULT_TIMEOUT_MS = 60_000;
export const DEFAULT_MAX_OUTPUT_BYTES = 8_000;

export function truncateTail(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  // keep the tail: slice from the end
  let out = text;
  while (Buffer.byteLength(out, 'utf8') > maxBytes && out.length > 0) {
    out = out.slice(1);
  }
  return '…[truncated]…\n' + out;
}

export function captureCommand(opts: CaptureOptions): Promise<CaptureResult> {
  const { command, cwd, timeoutMs = DEFAULT_TIMEOUT_MS, maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES } = opts;
  const shell = opts.shell ?? process.env.SHELL ?? '/bin/sh';
  return new Promise((resolve) => {
    const start = Date.now();
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const child = spawn(shell, ['-c', command], {
      cwd: cwd ?? process.cwd(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
      clearTimeout(timer);
      const durationMs = Date.now() - start;
      const combined = [stdout, stderr].filter(Boolean).join(stderr && stdout ? '\n--- stderr ---\n' : '');
      resolve({ exitCode: 124, durationMs, outputTail: truncateTail(combined, maxOutputBytes), timedOut: true });
    }, timeoutMs);
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
      if (stdout.length > maxOutputBytes * 2) stdout = stdout.slice(-maxOutputBytes * 2);
    });
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString('utf8');
      if (stderr.length > maxOutputBytes * 2) stderr = stderr.slice(-maxOutputBytes * 2);
    });
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ exitCode: 127, durationMs: Date.now() - start, outputTail: truncateTail(stderr || stdout, maxOutputBytes), timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const durationMs = Date.now() - start;
      const combined = [stdout, stderr].filter(Boolean).join(stderr && stdout ? '\n--- stderr ---\n' : '');
      const exitCode = timedOut ? 124 : (code ?? (timedOut ? 124 : 1));
      resolve({ exitCode, durationMs, outputTail: truncateTail(combined, maxOutputBytes), timedOut });
    });
  });
}

export async function recordCapture(store: LedgerStore, opts: CaptureOptions): Promise<{ id: number; result: CaptureResult }> {
  const result = await captureCommand(opts);
  const id = store.addRun({
    command: opts.command,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    cwd: opts.cwd ?? process.cwd(),
    outputTail: result.outputTail,
  });
  return { id, result };
}
