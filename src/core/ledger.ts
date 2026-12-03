import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface RunInput {
  command: string;
  exitCode: number;
  durationMs: number;
  cwd: string;
  outputTail?: string;
  timestamp?: number;
  rerunOf?: number | null;
}

export interface Run {
  id: number;
  command: string;
  exitCode: number;
  durationMs: number;
  cwd: string;
  outputTail: string;
  timestamp: number;
  rerunOf: number | null;
}

export interface SnippetInput {
  title: string;
  command: string;
  description?: string;
  runId?: number;
  createdAt?: number;
}

export interface Snippet {
  id: number;
  title: string;
  command: string;
  description: string;
  runId: number | null;
  createdAt: number;
}

export interface RunFilter {
  exitCode?: number;
  minDurationMs?: number;
  maxDurationMs?: number;
  cwd?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  command TEXT NOT NULL,
  exit_code INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  cwd TEXT NOT NULL DEFAULT '',
  output_tail TEXT NOT NULL DEFAULT '',
  timestamp INTEGER NOT NULL,
  rerun_of INTEGER REFERENCES runs(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_timestamp ON runs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_runs_exit_code ON runs(exit_code);
CREATE INDEX IF NOT EXISTS idx_runs_cwd ON runs(cwd);

CREATE TABLE IF NOT EXISTS snippets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  command TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  run_id INTEGER REFERENCES runs(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
`;

interface RunRow {
  id: number;
  command: string;
  exit_code: number;
  duration_ms: number;
  cwd: string;
  output_tail: string;
  timestamp: number;
  rerun_of: number | null;
}

interface SnippetRow {
  id: number;
  title: string;
  command: string;
  description: string;
  run_id: number | null;
  created_at: number;
}

function mapRun(r: RunRow): Run {
  return {
    id: r.id,
    command: r.command,
    exitCode: r.exit_code,
    durationMs: r.duration_ms,
    cwd: r.cwd,
    outputTail: r.output_tail,
    timestamp: r.timestamp,
    rerunOf: r.rerun_of ?? null,
  };
}

function mapSnippet(r: SnippetRow): Snippet {
  return {
    id: r.id,
    title: r.title,
    command: r.command,
    description: r.description,
    runId: r.run_id,
    createdAt: r.created_at,
  };
}

export class LedgerStore {
  readonly db: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(SCHEMA);
    this.migrate();
  }

  private migrate(): void {
    const cols = this.db.prepare("PRAGMA table_info(runs)").all() as { name: string }[];
    if (!cols.some((c) => c.name === 'rerun_of')) {
      this.db.exec('ALTER TABLE runs ADD COLUMN rerun_of INTEGER REFERENCES runs(id) ON DELETE SET NULL');
    }
  }

  addRun(input: RunInput): number {
    const ts = input.timestamp ?? Date.now();
    const info = this.db
      .prepare(
        `INSERT INTO runs (command, exit_code, duration_ms, cwd, output_tail, timestamp, rerun_of)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(input.command, input.exitCode, input.durationMs, input.cwd, input.outputTail ?? '', ts, input.rerunOf ?? null);
    return Number(info.lastInsertRowid);
  }

  getRun(id: number): Run | undefined {
    const row = this.db.prepare('SELECT * FROM runs WHERE id = ?').get(id) as RunRow | undefined;
    return row ? mapRun(row) : undefined;
  }

  listRuns(filter: RunFilter = {}): Run[] {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.exitCode !== undefined) {
      clauses.push('exit_code = ?');
      params.push(filter.exitCode);
    }
    if (filter.minDurationMs !== undefined) {
      clauses.push('duration_ms >= ?');
      params.push(filter.minDurationMs);
    }
    if (filter.maxDurationMs !== undefined) {
      clauses.push('duration_ms <= ?');
      params.push(filter.maxDurationMs);
    }
    if (filter.cwd !== undefined) {
      clauses.push('cwd = ?');
      params.push(filter.cwd);
    }
    if (filter.search !== undefined && filter.search.length > 0) {
      clauses.push('command LIKE ?');
      params.push(`%${filter.search}%`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = filter.limit ?? 100;
    const offset = filter.offset ?? 0;
    const rows = this.db
      .prepare(`SELECT * FROM runs ${where} ORDER BY timestamp DESC, id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as RunRow[];
    return rows.map(mapRun);
  }

  countRuns(filter: RunFilter = {}): number {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (filter.exitCode !== undefined) {
      clauses.push('exit_code = ?');
      params.push(filter.exitCode);
    }
    if (filter.minDurationMs !== undefined) {
      clauses.push('duration_ms >= ?');
      params.push(filter.minDurationMs);
    }
    if (filter.maxDurationMs !== undefined) {
      clauses.push('duration_ms <= ?');
      params.push(filter.maxDurationMs);
    }
    if (filter.cwd !== undefined) {
      clauses.push('cwd = ?');
      params.push(filter.cwd);
    }
    if (filter.search !== undefined && filter.search.length > 0) {
      clauses.push('command LIKE ?');
      params.push(`%${filter.search}%`);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const row = this.db.prepare(`SELECT COUNT(*) AS c FROM runs ${where}`).get(...params) as { c: number };
    return row.c;
  }

  addSnippet(input: SnippetInput): number {
    const ts = input.createdAt ?? Date.now();
    const info = this.db
      .prepare(
        `INSERT INTO snippets (title, command, description, run_id, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(input.title, input.command, input.description ?? '', input.runId ?? null, ts);
    return Number(info.lastInsertRowid);
  }

  getSnippet(id: number): Snippet | undefined {
    const row = this.db.prepare('SELECT * FROM snippets WHERE id = ?').get(id) as SnippetRow | undefined;
    return row ? mapSnippet(row) : undefined;
  }

  listSnippets(): Snippet[] {
    const rows = this.db
      .prepare('SELECT * FROM snippets ORDER BY created_at DESC, id DESC')
      .all() as SnippetRow[];
    return rows.map(mapSnippet);
  }

  deleteSnippet(id: number): boolean {
    const info = this.db.prepare('DELETE FROM snippets WHERE id = ?').run(id);
    return info.changes > 0;
  }

  close(): void {
    this.db.close();
  }
}
