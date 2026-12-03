import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LedgerStore } from '../src/core/ledger.js';

let dir: string;
let store: LedgerStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'commandledger-test-'));
  store = new LedgerStore(join(dir, 'ledger.db'));
});

afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('LedgerStore', () => {
  it('creates the database and schema on open', () => {
    expect(store.db).toBeDefined();
  });

  it('inserts a run and retrieves it', () => {
    const id = store.addRun({
      command: 'ls -la',
      exitCode: 0,
      durationMs: 12,
      cwd: '/tmp',
      outputTail: 'total 0',
      timestamp: Date.now(),
    });
    const run = store.getRun(id);
    expect(run).toBeDefined();
    expect(run!.command).toBe('ls -la');
    expect(run!.exitCode).toBe(0);
  });
});
