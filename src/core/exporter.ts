import type { LedgerStore, Run, Snippet } from './ledger.js';

export const EXPORT_VERSION = 1;

export interface LedgerExport {
  version: number;
  exportedAt: string;
  runs: Run[];
  snippets: Snippet[];
}

export function exportLedger(store: LedgerStore): LedgerExport {
  const runs = store.listRuns({ limit: 100000, offset: 0 });
  // listRuns orders by timestamp DESC; keep stable order for export
  runs.sort((a, b) => a.id - b.id);
  const snippets = store.listSnippets().sort((a, b) => a.id - b.id);
  return {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    runs,
    snippets,
  };
}

export function serializeExport(data: LedgerExport): string {
  return JSON.stringify(data, null, 2);
}

export function parseExport(json: string): LedgerExport {
  const data = JSON.parse(json) as Partial<LedgerExport>;
  if (!data || typeof data !== 'object') throw new Error('Invalid export: not an object');
  if (!Array.isArray(data.runs) || !Array.isArray(data.snippets)) {
    throw new Error('Invalid export: missing runs or snippets array');
  }
  return {
    version: typeof data.version === 'number' ? data.version : EXPORT_VERSION,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    runs: data.runs as Run[],
    snippets: data.snippets as Snippet[],
  };
}

export interface ImportResult {
  runsImported: number;
  snippetsImported: number;
}

export function importLedger(store: LedgerStore, data: LedgerExport): ImportResult {
  // Insert runs first, remapping ids so rerunOf references stay valid.
  const idMap = new Map<number, number>();
  for (const run of data.runs) {
    const newId = store.addRun({
      command: run.command,
      exitCode: run.exitCode,
      durationMs: run.durationMs,
      cwd: run.cwd,
      outputTail: run.outputTail,
      timestamp: run.timestamp,
      rerunOf: null, // set after remap below
    });
    idMap.set(run.id, newId);
  }
  // Second pass: fix rerunOf references
  const stmt = store.db.prepare('UPDATE runs SET rerun_of = ? WHERE id = ?');
  for (const run of data.runs) {
    if (run.rerunOf != null && idMap.has(run.rerunOf)) {
      stmt.run(idMap.get(run.rerunOf)!, idMap.get(run.id)!);
    }
  }
  let snippetsImported = 0;
  for (const snip of data.snippets) {
    const newRunId = snip.runId != null && idMap.has(snip.runId) ? idMap.get(snip.runId)! : undefined;
    store.addSnippet({
      title: snip.title,
      command: snip.command,
      description: snip.description,
      runId: newRunId,
      createdAt: snip.createdAt,
    });
    snippetsImported++;
  }
  return { runsImported: data.runs.length, snippetsImported };
}
