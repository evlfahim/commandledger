import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LedgerStore } from '../src/core/ledger.js';
import { exportLedger, serializeExport, parseExport, importLedger } from '../src/core/exporter.js';

let dir: string;
let store: LedgerStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cl-export-'));
  store = new LedgerStore(join(dir, 'test.db'));
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('export/import', () => {
  it('round-trips runs and snippets', () => {
    const r1 = store.addRun({ command: 'ls', exitCode: 0, durationMs: 5, cwd: '/tmp', timestamp: 1000 });
    const r2 = store.addRun({ command: 'false', exitCode: 1, durationMs: 3, cwd: '/tmp', timestamp: 2000, rerunOf: r1 });
    store.addSnippet({ title: 't', command: 'ls', runId: r1, createdAt: 3000 });

    const data = exportLedger(store);
    expect(data.runs).toHaveLength(2);
    expect(data.snippets).toHaveLength(1);
    const json = serializeExport(data);
    const parsed = parseExport(json);
    expect(parsed.runs).toHaveLength(2);

    const dir2 = mkdtempSync(join(tmpdir(), 'cl-export2-'));
    const store2 = new LedgerStore(join(dir2, 'test.db'));
    const res = importLedger(store2, parsed);
    expect(res.runsImported).toBe(2);
    expect(res.snippetsImported).toBe(1);
    const runs = store2.listRuns({ limit: 10 });
    expect(runs).toHaveLength(2);
    const rerun = runs.find((r) => r.command === 'false')!;
    const orig = runs.find((r) => r.command === 'ls')!;
    expect(rerun.rerunOf).toBe(orig.id);
    const snip = store2.listSnippets()[0];
    expect(snip.runId).toBe(orig.id);
    store2.close();
    rmSync(dir2, { recursive: true, force: true });
  });

  it('rejects invalid JSON', () => {
    expect(() => parseExport('{"foo":1}')).toThrow();
    expect(() => parseExport('not json')).toThrow();
  });
});
