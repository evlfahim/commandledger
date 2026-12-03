import { describe, it, expect, afterEach } from 'vitest';
import { LedgerStore } from '../src/core/ledger.js';
import { captureCommand, recordCapture, truncateTail } from '../src/core/capture.js';

describe('captureCommand', () => {
  it('captures stdout and exit code 0', async () => {
    const r = await captureCommand({ command: 'echo hello' });
    expect(r.exitCode).toBe(0);
    expect(r.outputTail).toContain('hello');
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('captures non-zero exit code and stderr', async () => {
    const r = await captureCommand({ command: 'echo oops >&2; exit 3' });
    expect(r.exitCode).toBe(3);
    expect(r.outputTail).toContain('oops');
  });

  it('times out long-running commands', async () => {
    const r = await captureCommand({ command: 'sleep 5', timeoutMs: 200 });
    expect(r.timedOut).toBe(true);
    expect(r.exitCode).toBe(124);
  });

  it('truncates long output to tail', async () => {
    const r = await captureCommand({ command: 'seq 1 5000', maxOutputBytes: 500 });
    expect(r.outputTail.length).toBeLessThanOrEqual(600);
    expect(r.outputTail).toContain('5000');
  });
});

describe('truncateTail', () => {
  it('returns short text unchanged', () => {
    expect(truncateTail('abc', 10)).toBe('abc');
  });
  it('keeps the end of long text', () => {
    const out = truncateTail('x'.repeat(1000), 100);
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out.endsWith('x'.repeat(50))).toBe(true);
  });
});

describe('recordCapture', () => {
  let store: LedgerStore;
  afterEach(() => store?.close());

  it('stores a run in the ledger', async () => {
    store = new LedgerStore(':memory:');
    const { id, result } = await recordCapture(store, { command: 'echo hi' });
    const run = store.getRun(id);
    expect(run).toBeDefined();
    expect(run!.command).toBe('echo hi');
    expect(run!.exitCode).toBe(0);
    expect(run!.outputTail).toContain('hi');
    expect(run!.durationMs).toBe(result.durationMs);
  });
});
