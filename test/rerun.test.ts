import { describe, it, expect, afterEach } from 'vitest';
import { LedgerStore } from '../src/core/ledger.js';
import { rerunRun } from '../src/core/rerun.js';

describe('rerunRun', () => {
  let store: LedgerStore;
  afterEach(() => store?.close());

  it('re-executes a past run and stores a new run linked via rerunOf', async () => {
    store = new LedgerStore(':memory:');
    const id = store.addRun({ command: 'echo rerun-me', exitCode: 0, durationMs: 1, cwd: process.cwd() });
    const { id: newId, run, result } = await rerunRun(store, id);
    expect(newId).not.toBe(id);
    expect(run.command).toBe('echo rerun-me');
    expect(run.exitCode).toBe(0);
    expect(run.outputTail).toContain('rerun-me');
    expect(run.rerunOf).toBe(id);
    expect(result.exitCode).toBe(0);
    expect(store.getRun(id)!.rerunOf).toBeNull();
  });

  it('preserves cwd and exit code of the original command', async () => {
    store = new LedgerStore(':memory:');
    const id = store.addRun({ command: 'exit 7', exitCode: 7, durationMs: 1, cwd: process.cwd() });
    const { run } = await rerunRun(store, id);
    expect(run.exitCode).toBe(7);
    expect(run.cwd).toBe(process.cwd());
  });

  it('throws for unknown run id', async () => {
    store = new LedgerStore(':memory:');
    await expect(rerunRun(store, 999)).rejects.toThrow('not found');
  });
});
