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

describe('LedgerStore filters and snippets', () => {
  it('filters runs by exit code, duration and search', () => {
    store.addRun({ command: 'npm test', exitCode: 1, durationMs: 50, cwd: '/a', timestamp: 1 });
    store.addRun({ command: 'npm run build', exitCode: 0, durationMs: 200, cwd: '/a', timestamp: 2 });
    store.addRun({ command: 'ls', exitCode: 0, durationMs: 5, cwd: '/b', timestamp: 3 });

    expect(store.listRuns({ exitCode: 1 })).toHaveLength(1);
    expect(store.listRuns({ minDurationMs: 100 })).toHaveLength(1);
    expect(store.listRuns({ search: 'build' })).toHaveLength(1);
    expect(store.listRuns({ cwd: '/b' })).toHaveLength(1);
    expect(store.countRuns({ exitCode: 0 })).toBe(2);
  });

  it('adds, lists, gets and deletes snippets', () => {
    const runId = store.addRun({ command: 'npm test', exitCode: 1, durationMs: 10, cwd: '/a' });
    const sid = store.addSnippet({ title: 'Test', command: 'npm test', runId });
    const snip = store.getSnippet(sid);
    expect(snip).toBeDefined();
    expect(snip!.runId).toBe(runId);
    expect(store.listSnippets()).toHaveLength(1);
    expect(store.deleteSnippet(sid)).toBe(true);
    expect(store.getSnippet(sid)).toBeUndefined();
  });
});
